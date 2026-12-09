import asyncio
import logging
from contextlib import asynccontextmanager, suppress
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.admin import ADMIN_PATH, admin_app, register_models
from app.admin_ui import router as admin_ui_router
from app.core.config import get_settings
from app.core.database import close_db, init_db
from app.core.logging import setup_logging

logger = logging.getLogger(__name__)


async def _recovery_purge_loop() -> None:
    from app.core.database import get_session
    from app.modules.recovery.purge import purge_expired

    while True:
        await asyncio.sleep(settings.RECOVERY_PURGE_INTERVAL_SECONDS)
        try:
            async with get_session() as session:
                purged = await purge_expired(session, limit=200)
            if purged:
                logger.info("Permanently removed %s expired recovery items", purged)
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Recovery purge failed")


@asynccontextmanager
async def lifespan(app: FastAPI):
    setup_logging()
    init_db()
    register_models()
    purge_task = asyncio.create_task(_recovery_purge_loop())
    try:
        yield
    finally:
        purge_task.cancel()
        with suppress(asyncio.CancelledError):
            await purge_task
        await close_db()


settings = get_settings()

BRAND_DIR = Path(__file__).resolve().parent / "static" / "brand"

app = FastAPI(
    title=settings.APP_NAME,
    version="0.1.0",
    lifespan=lifespan,
    docs_url="/docs" if settings.DEBUG else None,
    redoc_url="/redoc" if settings.DEBUG else None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _register_routers(application: FastAPI) -> None:
    from app.modules.accounting.router import router as accounting_router
    from app.modules.audits.router import router as audits_router
    from app.modules.auth.router import router as auth_router
    from app.modules.categories.router import router as categories_router
    from app.modules.contact.router import router as contact_router
    from app.modules.customer_prices.router import router as customer_prices_router
    from app.modules.customers.router import router as customers_router
    from app.modules.deliveries.router import router as deliveries_router
    from app.modules.documents.router import router as documents_router
    from app.modules.finance.router import router as finance_router
    from app.modules.imports.router import router as imports_router
    from app.modules.khata.router import router as khata_router
    from app.modules.notifications.router import router as notifications_router
    from app.modules.orders.router import router as orders_router
    from app.modules.predictions.router import router as predictions_router
    from app.modules.products.router import router as products_router
    from app.modules.recovery.router import router as recovery_router
    from app.modules.roles.router import router as roles_router
    from app.modules.routes.router import router as routes_router
    from app.modules.search.router import router as search_router
    from app.modules.suppliers.router import router as suppliers_router
    from app.modules.tenants.router import router as tenants_router
    from app.modules.transaction_types.router import router as transaction_types_router
    from app.modules.transactions.router import router as transactions_router
    from app.modules.users.router import router as users_router

    application.include_router(auth_router, prefix=settings.API_V1_PREFIX)
    application.include_router(contact_router, prefix=settings.API_V1_PREFIX)
    application.include_router(accounting_router, prefix=settings.API_V1_PREFIX)
    application.include_router(tenants_router, prefix=settings.API_V1_PREFIX)
    application.include_router(users_router, prefix=settings.API_V1_PREFIX)
    application.include_router(audits_router, prefix=settings.API_V1_PREFIX)
    application.include_router(categories_router, prefix=settings.API_V1_PREFIX)
    application.include_router(products_router, prefix=settings.API_V1_PREFIX)
    application.include_router(customers_router, prefix=settings.API_V1_PREFIX)
    application.include_router(customer_prices_router, prefix=settings.API_V1_PREFIX)
    application.include_router(roles_router, prefix=settings.API_V1_PREFIX)
    application.include_router(routes_router, prefix=settings.API_V1_PREFIX)
    application.include_router(transaction_types_router, prefix=settings.API_V1_PREFIX)
    application.include_router(transactions_router, prefix=settings.API_V1_PREFIX)
    application.include_router(imports_router, prefix=settings.API_V1_PREFIX)
    application.include_router(khata_router, prefix=settings.API_V1_PREFIX)
    application.include_router(suppliers_router, prefix=settings.API_V1_PREFIX)
    application.include_router(finance_router, prefix=settings.API_V1_PREFIX)
    application.include_router(orders_router, prefix=settings.API_V1_PREFIX)
    application.include_router(predictions_router, prefix=settings.API_V1_PREFIX)
    application.include_router(recovery_router, prefix=settings.API_V1_PREFIX)
    application.include_router(deliveries_router, prefix=settings.API_V1_PREFIX)
    application.include_router(documents_router, prefix=settings.API_V1_PREFIX)
    application.include_router(search_router, prefix=settings.API_V1_PREFIX)
    application.include_router(notifications_router, prefix=settings.API_V1_PREFIX)


_register_routers(app)

app.include_router(admin_ui_router)
app.mount("/brand", StaticFiles(directory=BRAND_DIR), name="brand")
app.mount(ADMIN_PATH, admin_app)


@app.get("/health")
async def health_check():
    return {"status": "ok", "service": settings.APP_NAME}


@app.get("/")
async def root():
    return {"message": "Mero Udhyog API", "version": "0.1.0"}
