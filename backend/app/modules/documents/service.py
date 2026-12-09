from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.documents.models import Document
from app.modules.documents.repository import DocumentRepository
from app.modules.documents.schemas import DocumentCreate, DocumentRead, DocumentUpdate


class DocumentService:
    def __init__(self, session: AsyncSession, tenant_id: UUID, user_id: UUID | None = None):
        self.session = session
        self.tenant_id = tenant_id
        self.user_id = user_id
        self.repo = DocumentRepository(session, tenant_id)

    async def list(self, limit: int, offset: int) -> list[DocumentRead]:
        rows = await self.repo.list(limit, offset)
        return [DocumentRead.model_validate(r) for r in rows]

    async def create(self, data: DocumentCreate) -> DocumentRead:
        row = Document(
            tenant_id=self.tenant_id,
            created_by=self.user_id,
            **data.model_dump(),
        )
        created = await self.repo.create(row)
        await self.sync_renewal_notification(created)
        return DocumentRead.model_validate(created)

    async def get(self, document_id: UUID) -> DocumentRead:
        return DocumentRead.model_validate(await self.repo.get(document_id))

    async def update(self, document_id: UUID, data: DocumentUpdate) -> DocumentRead:
        row = await self.repo.get(document_id)
        updates = data.model_dump(exclude_unset=True)
        # New renew date means a new renewal cycle.
        if "renew_date" in updates and updates["renew_date"] != row.renew_date:
            row.renewed_at = None
        for field, value in updates.items():
            setattr(row, field, value)
        updated = await self.repo.save(row)
        await self.sync_renewal_notification(updated)
        return DocumentRead.model_validate(updated)

    async def mark_renewed(self, document_id: UUID) -> DocumentRead:
        row = await self.repo.get(document_id)
        row.renewed_at = datetime.now(UTC)
        updated = await self.repo.save(row)
        await self._dismiss_renewal_notification(updated.id)
        return DocumentRead.model_validate(updated)

    async def delete(self, document_id: UUID) -> None:
        row = await self.repo.get(document_id)
        await self._dismiss_renewal_notification(row.id)
        await self.repo.delete(row)

    async def _dismiss_renewal_notification(self, document_id: UUID) -> None:
        from app.modules.notifications.repository import NotificationRepository

        notif = await NotificationRepository(self.session, self.tenant_id).get_by_dedupe(
            f"document-renew:{document_id}"
        )
        if notif is not None and notif.read_at is None:
            notif.read_at = datetime.now(UTC)
            await self.session.flush()

    async def sync_renewal_notification(self, row: Document) -> None:
        if not row.renew_date or not row.is_active:
            await self._dismiss_renewal_notification(row.id)
            return
        today = datetime.now(UTC).date()
        days = (row.renew_date - today).days
        # remind when due within a week (including overdue/upcoming within 7 days)
        if days > 7:
            await self._dismiss_renewal_notification(row.id)
            return
        # Once marked renewed for this renew cycle, keep dismissed until renew_date changes.
        if row.renewed_at is not None:
            await self._dismiss_renewal_notification(row.id)
            return

        from app.modules.notifications.service import NotificationService
        from app.modules.notifications.schemas import BACKOFFICE_ROLES

        due_text = "today" if days == 0 else ("overdue" if days < 0 else f"in {days} day{'s' if days != 1 else ''}")
        await NotificationService(self.session, self.tenant_id).notify(
            category="document",
            title=f"Document renewal due: {row.name}",
            message=f"{row.name} renew date is {row.renew_date.isoformat()} ({due_text}).",
            link="/documents",
            data={"document_id": str(row.id), "renew_date": row.renew_date.isoformat(), "severity": "warning"},
            recipient_roles=BACKOFFICE_ROLES,
            dedupe_key=f"document-renew:{row.id}",
            urgency="normal",
        )

    async def sync_due_reminders(self) -> int:
        # lightweight scan; called opportunistically.
        rows = await self.repo.list(limit=500, offset=0)
        count = 0
        for row in rows:
            before = row.updated_at
            await self.sync_renewal_notification(row)
            if row.updated_at != before:
                count += 1
        return count
