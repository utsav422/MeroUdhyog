from __future__ import annotations

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.documents.models import Document
from app.shared.exceptions import NotFoundError


class DocumentRepository:
    def __init__(self, session: AsyncSession, tenant_id: UUID):
        self.session = session
        self.tenant_id = tenant_id

    async def list(self, limit: int, offset: int) -> list[Document]:
        rows = (
            await self.session.execute(
                select(Document)
                .where(Document.tenant_id == self.tenant_id)
                .order_by(Document.renew_date.is_(None), Document.renew_date.asc(), Document.created_at.desc())
                .limit(limit)
                .offset(offset)
            )
        ).scalars().all()
        return list(rows)

    async def get(self, document_id: UUID) -> Document:
        row = (
            await self.session.execute(
                select(Document).where(Document.tenant_id == self.tenant_id, Document.id == document_id)
            )
        ).scalar_one_or_none()
        if row is None:
            raise NotFoundError("Document not found")
        return row

    async def create(self, row: Document) -> Document:
        self.session.add(row)
        await self.session.flush()
        await self.session.refresh(row)
        return row

    async def save(self, row: Document) -> Document:
        await self.session.flush()
        await self.session.refresh(row)
        return row

    async def delete(self, row: Document) -> None:
        await self.session.delete(row)
        await self.session.flush()
