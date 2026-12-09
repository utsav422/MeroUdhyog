from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class DocumentCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    document_type: str | None = Field(default=None, max_length=100)
    reference_number: str | None = Field(default=None, max_length=100)
    renew_date: date | None = None
    notes: str | None = None


class DocumentUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    document_type: str | None = Field(default=None, max_length=100)
    reference_number: str | None = Field(default=None, max_length=100)
    renew_date: date | None = None
    notes: str | None = None
    is_active: bool | None = None


class DocumentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    tenant_id: UUID
    name: str
    document_type: str | None
    reference_number: str | None
    renew_date: date | None
    notes: str | None
    renewed_at: datetime | None
    is_active: bool
    created_by: UUID | None
    created_at: datetime
    updated_at: datetime
