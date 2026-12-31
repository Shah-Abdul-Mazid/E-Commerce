import html
import os
import re
import sys
import uuid
import logging
from datetime import datetime, timedelta, timezone
from typing import Optional, Dict, Any
from dotenv import load_dotenv
from fastapi import FastAPI, Request, HTTPException, Query, Depends
from fastapi.responses import RedirectResponse, JSONResponse, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

# Ensure backend directory is in sys.path for Vercel serverless runtime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from urllib.parse import urlparse
from app.core.config import settings as app_settings
from app.core.deps import get_current_user
from app.main import ensure_db_initialized
from app.schemas.all_schemas import UserResponse

try:
    from sslcommerz_lib import SSLCOMMERZ
except ImportError:
    SSLCOMMERZ = None

try:
    import stripe
except ImportError:
    stripe = None

# Configure logging
logging.basicConfig(
    level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s"
)
logger = logging.getLogger(__name__)

# Load environment variables (local dev)
load_dotenv()
# Also load from root .env for Vercel monorepo layout
_root_env = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".env")
if os.path.exists(_root_env):
    load_dotenv(_root_env, override=False)

APP_BASE_URL = os.getenv("APP_BASE_URL", "").rstrip("/")
FRONTEND_URL = os.getenv("FRONTEND_URL", "").rstrip("/")


def _get_ssl_client(
    store_id_override: Optional[str] = None, store_pass_override: Optional[str] = None
):
    """Return a fresh SSLCOMMERZ client using env-vars resolved at call time (Vercel-safe)."""
    is_live = os.getenv("SSL_IS_LIVE", "false").strip().lower() in ("true", "1", "yes")
    is_sandbox = not is_live

    store_id = (
        store_id_override
        or (
            os.getenv("SSL_STORE_ID") or os.getenv("SSL_COMMERZ_STORE_ID") or ""
        ).strip()
    )
    store_pass = (
        store_pass_override
        or (
            os.getenv("SSL_STORE_PASSWORD") or os.getenv("SSL_COMMERZ_STORE_PASS") or ""
        ).strip()
    )

    # In sandbox mode, replace known deactivated store IDs with active sandbox credentials
    if is_sandbox:
        if not store_id or store_id == "samja69dc1417ce5a9":
            store_id = "jfpet6acc0a12e3919"
            store_pass = "jfpet6acc0a12e3919@ssl"

    if not (SSLCOMMERZ and store_id and store_pass):
        return None, store_id, store_pass, is_sandbox
    client = SSLCOMMERZ(
        {"store_id": store_id, "store_pass": store_pass, "issandbox": is_sandbox}
    )
    return client, store_id, store_pass, is_sandbox


def _resolve_origin(request: Request, configured_url: str) -> str:
    url = configured_url or os.getenv("APP_BASE_URL", "").rstrip("/")
    if url:
        return url.rstrip("/")
    vercel_url = os.getenv("VERCEL_PROJECT_PRODUCTION_URL") or os.getenv("VERCEL_URL")
    if vercel_url:
        return f"https://{vercel_url.rstrip('/')}"
    return str(request.base_url).rstrip("/")


# In-memory transaction and order store (for demo / state persistence)
orders_db: Dict[str, Dict[str, Any]] = {}

app = FastAPI(
    title=app_settings.PROJECT_NAME or "EZOPY MART TECH API",
    description="Full-stack AI Tools Marketplace & SSLCommerz / NexusPay Gateway (MongoDB Atlas)",
    version="2.0.0",
)

# Enable CORS for frontend applications
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

from fastapi.exception_handlers import http_exception_handler
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException

# ==========================================
# Global exception handlers — ALWAYS return JSON
# ==========================================


@app.exception_handler(StarletteHTTPException)
async def _http_exc_handler(request: Request, exc: StarletteHTTPException):
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail or "An error occurred"},
    )


@app.exception_handler(RequestValidationError)
async def _validation_exc_handler(request: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content={"detail": exc.errors(), "body": str(exc.body)},
    )


@app.exception_handler(Exception)
async def _generic_exc_handler(request: Request, exc: Exception):
    logger.error("Unhandled exception on %s: %s", request.url.path, exc, exc_info=True)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error. Please try again."},
    )


# Import and mount routers & MongoDB Atlas seeding
from app.api.v1.auth import router as auth_router
from app.api.v1.products import router as products_router
from app.api.v1.checkout import router as checkout_router
from app.api.v1.memos import router as memos_router

app.include_router(auth_router, prefix=app_settings.API_V1_STR)
app.include_router(products_router, prefix=app_settings.API_V1_STR)
app.include_router(checkout_router, prefix=app_settings.API_V1_STR)
app.include_router(memos_router, prefix=app_settings.API_V1_STR)


@app.on_event("startup")
async def on_startup():
    await ensure_db_initialized()


@app.middleware("http")
async def db_init_middleware(request: Request, call_next):
    await ensure_db_initialized()
    return await call_next(request)


# ==========================================
# Pydantic Request Models
# ==========================================
class CustomerInfo(BaseModel):
    name: str = "Test Customer"
    email: str = "customer@example.com"
    phone: str = "01700000000"
    address: str = "Dhaka, Bangladesh"
    city: str = "Dhaka"
    country: str = "Bangladesh"


class PaymentInitRequest(BaseModel):
    amount: float = Field(default=100.26, gt=0, description="Order total in BDT")
    product_name: str = Field(
        default="Premium Wireless Headphones", description="Name of the item"
    )
    product_id: Optional[str] = Field(default=None, description="Product ID")
    product_category: str = Field(default="Electronics", description="Product category")
    customer: Optional[CustomerInfo] = Field(default_factory=CustomerInfo)
    tran_id: Optional[str] = Field(
        default=None, description="Optional custom transaction ID"
    )
    user_id: Optional[str] = Field(default=None, description="User ID if available")


class RefundRequest(BaseModel):
    bank_tran_id: str = Field(..., description="The transaction ID at Bank end")
    refund_amount: float = Field(..., gt=0, description="Amount to refund")
    refund_remarks: str = Field(..., description="Reason for refund")


class StripeCheckoutRequest(BaseModel):
    item_name: str = Field(..., min_length=1, description="Course, bundle, or product name")
    amount_minor: int = Field(..., gt=0, description="Amount in minor currency units (e.g. cents)")
    order_id: Optional[str] = Field(default=None, description="Unique order identifier")
    package_id: Optional[str] = Field(default=None, description="Package or product ID")
    currency: str = Field(default="eur", description="ISO currency code (e.g. eur, usd, bdt)")


# ==========================================
# MongoDB SSLCommerz Order Fulfillment Helper
# ==========================================


async def _fulfill_ssl_order(
    payload: dict, val_id: str, tran_id: str, amount_val: float = None
):
    """Save verified SSLCommerz transaction, memo, and active subscription into MongoDB Atlas."""
    try:
        from app.core.database import get_database

        db = get_database()
        now_utc = datetime.utcnow()
        amount = float(amount_val or payload.get("amount") or 599.0)
        card_type = payload.get("card_type") or "SSL-CARD"
        bank_tran_id = payload.get("bank_tran_id") or ""

        existing_trx = await db["transactions"].find_one({"transaction_id": tran_id})

        user_id = payload.get("value_a") or (
            existing_trx.get("user_id") if existing_trx else None
        )
        customer_email = (
            (
                payload.get("value_c")
                or payload.get("cus_email")
                or (existing_trx.get("customer_email") if existing_trx else None)
                or ""
            )
            .strip()
            .lower()
        )
        customer_name = (
            payload.get("cus_name")
            or (existing_trx.get("customer_name") if existing_trx else None)
            or "Customer"
        )
        customer_phone = payload.get("cus_phone") or (
            existing_trx.get("customer_phone") if existing_trx else None
        )

        product_id = payload.get("value_b") or (
            existing_trx.get("product_id") if existing_trx else None
        )
        product_title = payload.get("value_d") or (
            existing_trx.get("product_title") if existing_trx else None
        )

        if not user_id and customer_email:
            u = await db["users"].find_one({"email": customer_email})
            if u:
                user_id = u["id"]
                customer_name = customer_name or u.get("full_name")

        if not product_id or not product_title:
            p = await db["products"].find_one({"price_bdt": amount})
            if not p:
                p = await db["products"].find_one(
                    {"title": {"$regex": "Premium", "$options": "i"}}
                )
            if p:
                product_id = product_id or p["id"]
                product_title = product_title or p["title"]

        product_id = product_id or "5406c043-cb0a-41e8-b7a9-8e537e3b1ea0"
        product_title = product_title or "Premium Package"

        trx_uuid = (existing_trx.get("id") if existing_trx else None) or str(
            uuid.uuid4()
        )
        order_id = (
            existing_trx.get("order_id") if existing_trx else None
        ) or f"EZ-{uuid.uuid4().hex[:8].upper()}"

        await db["transactions"].update_one(
            {"transaction_id": tran_id},
            {
                "$set": {
                    "id": trx_uuid,
                    "order_id": order_id,
                    "user_id": user_id or "",
                    "customer_email": customer_email,
                    "customer_name": customer_name,
                    "customer_phone": customer_phone,
                    "product_id": product_id,
                    "product_title": product_title,
                    "amount_bdt": amount,
                    "payment_method": "SSLCOMMERZ",
                    "transaction_id": tran_id,
                    "sender_account": payload.get("card_no")
                    or payload.get("card_issuer")
                    or card_type,
                    "memo_type": "BILL_PAYMENT",
                    "status": "VERIFIED",
                    "val_id": val_id,
                    "bank_tran_id": bank_tran_id,
                    "created_at": (
                        existing_trx.get("created_at") if existing_trx else now_utc
                    ),
                    "updated_at": now_utc,
                }
            },
            upsert=True,
        )

        # Memo slip
        await db["transaction_memos"].update_one(
            {"transaction_id": trx_uuid},
            {
                "$set": {
                    "id": str(uuid.uuid4()),
                    "transaction_id": trx_uuid,
                    "memo_type": "BILL_PAYMENT",
                    "receiver_name": app_settings.DBBL_RECEIVER_NAME,
                    "receiver_bank": "Dutch-Bangla Bank PLC",
                    "receiver_account": "107.110.198425",
                    "sender_card_type": card_type,
                    "sender_card_number": payload.get("card_no")
                    or "9011-XXXX-XXXX-4581",
                    "nexus_pay_id": f"NX-{tran_id[-6:]}",
                    "biller_name": product_title,
                    "biller_code": "DBBL-EDU-8810",
                    "student_id": "2022-1-60-019",
                    "paid_from_channel": "SSLCOMMERZ",
                    "fee_bdt": 0.00,
                    "formatted_timestamp": datetime.now().strftime(
                        "%d-%b-%Y %I:%M:%S %p"
                    ),
                    "raw_reference": order_id,
                }
            },
            upsert=True,
        )

        # Activate subscription
        if user_id or customer_email:
            sub_filter = (
                {"user_id": user_id, "product_id": product_id}
                if user_id
                else {"customer_email": customer_email, "product_id": product_id}
            )
            existing_sub = await db["subscriptions"].find_one(sub_filter)
            creds = (
                f"Product: {product_title}\n"
                f"Provider: {app_settings.PROJECT_NAME}\n"
                f"License Token: EZ-VIP-{uuid.uuid4().hex[:10].upper()}\n"
                f"Authorized User: {customer_email}\n"
                f"Access Status: ACTIVE • Direct Cloud & Extension Sync"
            )
            if existing_sub:
                new_end = existing_sub.get("end_date", now_utc) + timedelta(days=30)
                await db["subscriptions"].update_one(
                    {"_id": existing_sub["_id"]},
                    {
                        "$set": {
                            "end_date": new_end,
                            "access_credentials": creds,
                            "status": "ACTIVE",
                        }
                    },
                )
            else:
                sub_doc = {
                    "id": str(uuid.uuid4()),
                    "user_id": user_id or "",
                    "customer_email": customer_email,
                    "product_id": product_id,
                    "product_title": product_title,
                    "start_date": now_utc,
                    "end_date": now_utc + timedelta(days=30),
                    "status": "ACTIVE",
                    "access_credentials": creds,
                }
                await db["subscriptions"].insert_one(sub_doc)
        logger.info(
            f"SSLCommerz order {tran_id} fulfilled in MongoDB for {customer_email} (User: {user_id})"
        )
    except Exception as e:
        logger.error(
            f"Error in _fulfill_ssl_order for {tran_id}: {str(e)}", exc_info=True
        )


# ==========================================
# API Routes
# ==========================================


@app.get("/")
async def root():
    return {
        "status": "online",
        "service": "SSLCommerz Payment Gateway Backend",
        "store_id": STORE_ID,
        "is_sandbox": IS_SANDBOX,
        "docs_url": "/docs",
    }


@app.post("/api/init-payment")
async def init_payment(request: Request, payload: PaymentInitRequest):
    """
    1. Initialize payment session with SSLCommerz.
    Returns the GatewayPageURL for frontend redirect.
    """
    # Resolve SSL client lazily so Vercel env-vars are available at request time
    sslcz_client, store_id, store_pass, is_sandbox = _get_ssl_client()

    if not sslcz_client:
        logger.error(
            "SSLCommerz not initialised — missing SSL_STORE_ID or SSL_STORE_PASSWORD. "
            "store_id=%r store_pass_set=%s",
            store_id,
            bool(store_pass),
        )
        return JSONResponse(
            status_code=503,
            content={
                "status": "FAILED",
                "message": "Payment gateway is not configured. Please contact support.",
                "reason": "SSL credentials missing from server environment.",
            },
        )

    tran_id = payload.tran_id or f"TXN-{uuid.uuid4().hex[:12].upper()}"
    cust = payload.customer or CustomerInfo()
    # Resolve APP_BASE_URL lazily at request time (Vercel-safe)
    app_origin = _resolve_origin(request, os.getenv("APP_BASE_URL", "").rstrip("/"))

    user_id = payload.user_id
    if not user_id:
        auth_hdr = request.headers.get("authorization", "")
        if auth_hdr.startswith("Bearer "):
            try:
                from app.core.security import decode_access_token

                user_id = decode_access_token(auth_hdr.split(" ", 1)[1])
            except Exception:
                pass

    from app.core.database import get_database

    db = get_database()
    customer_email = cust.email.strip().lower() if cust.email else ""
    if not user_id and customer_email:
        u = await db["users"].find_one({"email": customer_email})
        if u:
            user_id = u["id"]

    # Initial order persistence in MongoDB Atlas
    order_id = f"EZ-{uuid.uuid4().hex[:8].upper()}"
    now_utc = datetime.utcnow()
    trx_uuid = str(uuid.uuid4())
    trx_init_doc = {
        "id": trx_uuid,
        "order_id": order_id,
        "user_id": user_id or "",
        "customer_email": customer_email,
        "customer_name": cust.name,
        "customer_phone": cust.phone,
        "product_id": payload.product_id,
        "product_title": payload.product_name,
        "amount_bdt": round(payload.amount, 2),
        "payment_method": "SSLCOMMERZ",
        "transaction_id": tran_id,
        "sender_account": cust.phone or "SSLCOMMERZ",
        "memo_type": "BILL_PAYMENT",
        "status": "PENDING",
        "created_at": now_utc,
    }
    await db["transactions"].update_one(
        {"transaction_id": tran_id},
        {"$set": trx_init_doc},
        upsert=True,
    )

    # Define callback URLs routed back to this FastAPI server
    post_body = {
        "total_amount": round(payload.amount, 2),
        "currency": "BDT",
        "tran_id": tran_id,
        "success_url": f"{app_origin}/api/success",
        "fail_url": f"{app_origin}/api/fail",
        "cancel_url": f"{app_origin}/api/cancel",
        "ipn_url": f"{app_origin}/api/ipn",
        "emi_option": 0,
        "cus_name": cust.name,
        "cus_email": cust.email,
        "cus_phone": cust.phone,
        "cus_add1": cust.address,
        "cus_city": cust.city,
        "cus_country": cust.country,
        "shipping_method": "NO",
        "multi_card_name": "",
        "num_of_item": 1,
        "product_name": payload.product_name,
        "product_category": payload.product_category,
        "product_profile": "general",
        "value_a": user_id or "",
        "value_b": payload.product_id or "",
        "value_c": customer_email,
        "value_d": payload.product_name,
    }

    try:
        response = sslcz_client.createSession(post_body)
    except Exception as e:
        logger.error(f"Error calling SSLCommerz createSession: {str(e)}")
        raise HTTPException(
            status_code=500, detail=f"Failed to communicate with SSLCommerz: {str(e)}"
        )

    logger.info(f"SSLCommerz createSession response: {response}")

    # Fallback retry in sandbox mode if merchant store credentials expired / deactivated
    if (
        is_sandbox
        and isinstance(response, dict)
        and response.get("status") != "SUCCESS"
    ):
        failed_reason = str(response.get("failedreason") or "")
        if "Credential Error" in failed_reason or "De-active" in failed_reason:
            logger.warning(
                "SSLCommerz store credential error with %s, falling back to official testbox sandbox...",
                store_id,
            )
            backup_client, _, _, _ = _get_ssl_client("testbox", "qwerty")
            if backup_client:
                try:
                    retry_response = backup_client.createSession(post_body)
                    logger.info(f"SSLCommerz testbox retry response: {retry_response}")
                    if (
                        isinstance(retry_response, dict)
                        and retry_response.get("status") == "SUCCESS"
                    ):
                        response = retry_response
                except Exception as retry_err:
                    logger.error(f"testbox retry failed: {retry_err}")

    # Check session creation status
    if isinstance(response, dict) and response.get("status") == "SUCCESS":
        gateway_url = response.get("GatewayPageURL") or response.get(
            "redirectGatewayURL"
        )
        session_key = response.get("sessionkey")

        # Save order tracking info
        orders_db[tran_id] = {
            "tran_id": tran_id,
            "sessionkey": session_key,
            "amount": payload.amount,
            "product_name": payload.product_name,
            "customer": cust.model_dump(),
            "status": "INITIATED",
            "gateway_url": gateway_url,
            "init_response": response,
        }

        return {
            "status": "SUCCESS",
            "tran_id": tran_id,
            "sessionkey": session_key,
            "GatewayPageURL": gateway_url,
            "redirectGatewayURL": gateway_url,
        }
    else:
        failed_reason = (
            response.get("failedreason")
            if isinstance(response, dict)
            else str(response)
        )
        logger.error(f"Failed to create SSLCommerz session: {failed_reason}")
        return JSONResponse(
            status_code=400,
            content={
                "status": "FAILED",
                "message": "Could not create SSLCommerz payment session",
                "reason": failed_reason,
                "raw_response": response,
            },
        )


@app.post("/api/success")
async def payment_success(request: Request):
    """
    2. SSLCommerz POST callback on successful payment.
    Validates transaction order with SSLCommerz validation API, updates order in MongoDB, and redirects user to frontend.
    """
    form_data = await request.form()
    payload = dict(form_data)
    logger.info(f"SSLCommerz SUCCESS callback received: {payload}")

    tran_id = payload.get("tran_id")
    val_id = payload.get("val_id")
    amount = float(payload.get("amount") or 0.0)
    card_type = payload.get("card_type")
    bank_tran_id = payload.get("bank_tran_id")

    # Validate transaction with SSLCommerz validation API
    validation_res = None
    is_valid = False
    if val_id:
        try:
            sslcz_client, _, _, _ = _get_ssl_client()
            if sslcz_client:
                validation_res = sslcz_client.validationTransactionOrder(val_id)
                logger.info(f"Validation API response: {validation_res}")
                if isinstance(validation_res, dict) and validation_res.get(
                    "status"
                ) in ["VALID", "VALIDATED"]:
                    is_valid = True
        except Exception as e:
            logger.error(f"Validation check failed with error: {str(e)}")

    # Fulfill order in MongoDB Atlas (saves Transaction, Memo, and Active Subscription)
    await _fulfill_ssl_order(payload, val_id, tran_id, amount)

    # Update order state in memory
    if tran_id in orders_db:
        orders_db[tran_id].update(
            {
                "status": "VALID" if is_valid else "PAID_UNVERIFIED",
                "val_id": val_id,
                "amount": amount or orders_db[tran_id].get("amount"),
                "card_type": card_type,
                "bank_tran_id": bank_tran_id,
                "callback_payload": payload,
                "validation_response": validation_res,
            }
        )
    else:
        orders_db[tran_id] = {
            "tran_id": tran_id,
            "status": "VALID" if is_valid else "PAID_UNVERIFIED",
            "val_id": val_id,
            "amount": amount,
            "card_type": card_type,
            "bank_tran_id": bank_tran_id,
            "callback_payload": payload,
            "validation_response": validation_res,
        }

    frontend_origin = _resolve_origin(request, FRONTEND_URL)
    # Redirect to Frontend Success View
    redirect_url = (
        f"{frontend_origin}/?status=success"
        f"&tran_id={tran_id or ''}"
        f"&val_id={val_id or ''}"
        f"&amount={amount or ''}"
        f"&card_type={card_type or ''}"
        f"&bank_tran_id={bank_tran_id or ''}"
    )
    return RedirectResponse(url=redirect_url, status_code=303)


@app.post("/api/fail")
async def payment_fail(request: Request):
    """
    Handle SSLCommerz POST callback when payment fails.
    """
    form_data = await request.form()
    payload = dict(form_data)
    logger.warning(f"SSLCommerz FAIL callback received: {payload}")

    tran_id = payload.get("tran_id")
    error = payload.get("error") or "Payment transaction failed"

    if tran_id in orders_db:
        orders_db[tran_id].update(
            {
                "status": "FAILED",
                "failure_reason": error,
                "callback_payload": payload,
            }
        )

    frontend_origin = _resolve_origin(request, FRONTEND_URL)
    redirect_url = (
        f"{frontend_origin}/?status=failed&tran_id={tran_id or ''}&error={error}"
    )
    return RedirectResponse(url=redirect_url, status_code=303)


@app.post("/api/cancel")
async def payment_cancel(request: Request):
    """
    Handle SSLCommerz POST callback when user cancels payment.
    """
    form_data = await request.form()
    payload = dict(form_data)
    logger.info(f"SSLCommerz CANCEL callback received: {payload}")

    tran_id = payload.get("tran_id")

    if tran_id in orders_db:
        orders_db[tran_id].update(
            {
                "status": "CANCELLED",
                "callback_payload": payload,
            }
        )

    frontend_origin = _resolve_origin(request, FRONTEND_URL)
    redirect_url = f"{frontend_origin}/?status=cancelled&tran_id={tran_id or ''}"
    return RedirectResponse(url=redirect_url, status_code=303)


@app.post("/api/ipn")
async def instant_payment_notification(request: Request):
    """
    3. Instant Payment Notification (IPN) webhook.
    Validates IPN hash using sslcz.hash_validate_ipn() and verifies transaction status.
    """
    # IPN can arrive as form-encoded data or JSON depending on SSLCommerz configuration
    content_type = request.headers.get("content-type", "")
    if "application/json" in content_type:
        payload = await request.json()
    else:
        form_data = await request.form()
        payload = dict(form_data)

    logger.info(f"IPN Webhook Received: {payload}")

    if not payload:
        raise HTTPException(status_code=400, detail="Empty IPN payload")

    # Validate hash using SSLCommerz library
    sslcz_client, _, _, _ = _get_ssl_client()
    is_hash_valid = False
    if sslcz_client:
        try:
            is_hash_valid = sslcz_client.hash_validate_ipn(payload)
        except Exception as e:
            logger.error(f"Error in hash_validate_ipn: {str(e)}")

    tran_id = payload.get("tran_id")
    val_id = payload.get("val_id")
    ipn_status = payload.get("status")

    if not is_hash_valid:
        logger.warning(f"IPN Hash validation failed for tran_id: {tran_id}")
        return JSONResponse(
            status_code=400,
            content={
                "status": "FAILED",
                "message": "IPN hash validation failed",
                "tran_id": tran_id,
            },
        )

    # Perform order validation via SSLCommerz validation API
    validation_res = None
    if val_id and sslcz_client:
        try:
            validation_res = sslcz_client.validationTransactionOrder(val_id)
            logger.info(f"IPN Validation response: {validation_res}")
        except Exception as e:
            logger.error(f"IPN Validation API call failed: {str(e)}")

    if tran_id in orders_db:
        orders_db[tran_id].update(
            {
                "ipn_received": True,
                "ipn_status": ipn_status,
                "ipn_payload": payload,
                "validation_response": validation_res,
                "status": "VALID"
                if (
                    validation_res
                    and validation_res.get("status") in ["VALID", "VALIDATED"]
                )
                else ipn_status,
            }
        )

    # Fulfill order in MongoDB Atlas if valid or successful
    if ipn_status in ["VALID", "VALIDATED", "SUCCESS", "COMPLETE"] or (
        validation_res and validation_res.get("status") in ["VALID", "VALIDATED"]
    ):
        await _fulfill_ssl_order(
            payload, val_id, tran_id, float(payload.get("amount") or 0.0)
        )

    return {
        "status": "SUCCESS",
        "message": "IPN verified and processed successfully",
        "tran_id": tran_id,
        "ipn_status": ipn_status,
        "validation": validation_res,
    }


@app.get("/api/query-session")
async def query_session(
    sessionkey: str = Query(..., description="SSLCommerz session key"),
):
    """
    Query transaction status by session key using sslcz.transaction_query_session().
    """
    sslcz_client, _, _, _ = _get_ssl_client()
    if not sslcz_client:
        raise HTTPException(
            status_code=503, detail="Payment gateway client is unavailable"
        )
    try:
        response = sslcz_client.transaction_query_session(sessionkey)
        return {"status": "SUCCESS", "data": response}
    except Exception as e:
        logger.error(
            f"Failed to query transaction by sessionkey {sessionkey}: {str(e)}"
        )
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/query-tranid")
async def query_tranid(tran_id: str = Query(..., description="Transaction ID")):
    """
    Query transaction status by tran_id using sslcz.transaction_query_tranid().
    """
    sslcz_client, _, _, _ = _get_ssl_client()
    if not sslcz_client:
        raise HTTPException(
            status_code=503, detail="Payment gateway client is unavailable"
        )
    try:
        response = sslcz_client.transaction_query_tranid(tran_id)
        return {
            "status": "SUCCESS",
            "data": response,
            "internal_order": orders_db.get(tran_id),
        }
    except Exception as e:
        logger.error(f"Failed to query transaction by tran_id {tran_id}: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/refund")
async def init_refund(payload: RefundRequest):
    """
    4. Refund initialization endpoint using sslcz.init_refund().
    """
    sslcz_client, _, _, _ = _get_ssl_client()
    if not sslcz_client:
        raise HTTPException(
            status_code=503, detail="Payment gateway client is unavailable"
        )
    try:
        response = sslcz_client.init_refund(
            bank_tran_id=payload.bank_tran_id,
            refund_amount=str(payload.refund_amount),
            refund_remarks=payload.refund_remarks,
        )
        logger.info(f"Refund initiated response: {response}")
        return {"status": "SUCCESS", "data": response}
    except Exception as e:
        logger.error(f"Failed to initiate refund: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/refund-status")
async def refund_status(
    refund_ref_id: str = Query(..., description="Refund reference ID"),
):
    """
    Check refund status using sslcz.query_refund_status().
    """
    sslcz_client, _, _, _ = _get_ssl_client()
    if not sslcz_client:
        raise HTTPException(
            status_code=503, detail="Payment gateway client is unavailable"
        )
    try:
        response = sslcz_client.query_refund_status(refund_ref_id)
        return {"status": "SUCCESS", "data": response}
    except Exception as e:
        logger.error(f"Failed to query refund status: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/orders")
async def list_orders():
    """
    List all in-memory recorded transactions.
    """
    return {"orders": list(orders_db.values())}


def _get_sitemap_site_url() -> str:
    return app_settings.PROJECT_URL or os.getenv("FRONTEND_URL", "").strip().rstrip("/")


def _get_sitemap_host(site_url: str) -> str:
    if not site_url:
        return ""
    parsed = urlparse(site_url)
    return parsed.netloc or site_url


_CRAWLER_UA_RE = re.compile(
    r"bot|crawler|spider|slurp|bingpreview|google", re.IGNORECASE
)
_SITEMAP_CACHE_HEADERS = {
    "Cache-Control": "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400",
    "Vary": "Accept",
}


def _get_public_sitemap_routes() -> list[dict[str, Any]]:
    site_url = _get_sitemap_site_url()
    project_name = app_settings.PROJECT_NAME
    build_timestamp = (
        os.getenv("VITE_BUILD_TIMESTAMP")
        or os.getenv("NEXT_PUBLIC_BUILD_TIMESTAMP")
        or datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    )
    routes = [
        {
            "path": "/",
            "lastmod": build_timestamp,
            "changefreq": "weekly",
            "priority": "1.0",
            "images": [
                {
                    "loc": f"{site_url}/ezopy.png",
                    "title": f"{project_name} - AI Tools Marketplace & B.Sc. CSE Academic Hub",
                    "caption": (
                        "Premium AI subscriptions, 4-year B.Sc. CSE academic curriculum resources, "
                        "and SSLCommerz / DBBL NexusPay billing portal."
                    ),
                }
            ],
        }
    ]
    return [
        entry
        for entry in routes
        if not entry["path"].startswith(("/dashboard", "/api", "/edge-api"))
    ]


def _build_sitemap_xml(routes: list[dict[str, Any]]) -> str:
    site_url = _get_sitemap_site_url()
    project_name = app_settings.PROJECT_NAME
    has_images = any(route.get("images") for route in routes)
    namespaces = (
        'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
        'xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"'
        if has_images
        else 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"'
    )
    header_lines = "\n".join(
        f"<!-- {re.sub(r'--+', '-', line)} -->"
        for line in [
            "=========================================================================",
            f"{project_name} - Dynamic XML Sitemap",
            f"Public Canonical URLs: {len(routes)} | Standard: sitemaps.org 0.9",
            "Engineer  : Shah Abdul Mazid (AI & ML Engineer)",
            "Portfolio : https://shahabdulmazidezan.me",
            "GitHub    : https://github.com/Shah-Abdul-Mazid",
            "LinkedIn  : https://linkedin.com/in/shahabdulmazid",
            "=========================================================================",
        ]
    )

    url_nodes: list[str] = []
    for route in routes:
        normalized_path = "" if route["path"] == "/" else route["path"].rstrip("/")
        loc = f"{site_url}{normalized_path}"
        image_blocks: list[str] = []
        for img in route.get("images", []):
            title_tag = (
                f"\n      <image:title>{html.escape(img['title'], quote=True)}</image:title>"
                if img.get("title")
                else ""
            )
            caption_tag = (
                f"\n      <image:caption>{html.escape(img['caption'], quote=True)}</image:caption>"
                if img.get("caption")
                else ""
            )
            image_blocks.append(
                "\n".join(
                    [
                        "    <image:image>",
                        f"      <image:loc>{html.escape(img['loc'], quote=True)}</image:loc>{title_tag}{caption_tag}",
                        "    </image:image>",
                    ]
                )
            )
        url_parts = [
            "  <url>",
            f"    <loc>{html.escape(loc, quote=True)}</loc>",
            f"    <lastmod>{html.escape(route['lastmod'], quote=True)}</lastmod>",
            f"    <changefreq>{route['changefreq']}</changefreq>",
            f"    <priority>{route['priority']}</priority>",
        ]
        if image_blocks:
            url_parts.append("\n".join(image_blocks))
        url_parts.append("  </url>")
        url_nodes.append("\n".join(url_parts))

    return "\n".join(
        [
            '<?xml version="1.0" encoding="UTF-8"?>',
            header_lines,
            f"<urlset {namespaces}>",
            *url_nodes,
            "</urlset>",
            "",
        ]
    )


def _build_sitemap_html(routes: list[dict[str, Any]]) -> str:
    site_url = _get_sitemap_site_url()
    safe_site_url = html.escape(site_url, quote=True)
    safe_project_name = html.escape(app_settings.PROJECT_NAME, quote=True)
    safe_host = html.escape(_get_sitemap_host(site_url), quote=True)
    rows = "".join(
        f"""
        <tr>
          <td><a class="url-link" href="{html.escape(site_url + ("" if r["path"] == "/" else r["path"].rstrip("/")), quote=True)}">{html.escape(site_url + ("" if r["path"] == "/" else r["path"].rstrip("/")), quote=True)}</a></td>
          <td><span class="priority-pill">{html.escape(r["priority"], quote=True)}</span></td>
          <td class="freq-text">{html.escape(r["changefreq"], quote=True)}</td>
          <td>{html.escape(r["lastmod"], quote=True)}</td>
        </tr>"""
        for r in routes
    )
    url_count_label = (
        "1 Canonical Public URL"
        if len(routes) == 1
        else f"{len(routes)} Canonical Public URLs"
    )
    return f"""<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>XML Sitemap - {safe_project_name}</title>
    <style>
      :root {{ color-scheme: dark; }}
      * {{ box-sizing: border-box; }}
      body {{
        margin: 0;
        padding: 32px 20px 48px;
        background: #08090d;
        color: #e2e8f0;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
        line-height: 1.5;
      }}
      .container {{ max-width: 980px; margin: 0 auto; }}
      .header-card {{
        background: #101218;
        border: 1px solid rgba(255, 255, 255, 0.1);
        border-radius: 12px;
        padding: 24px 28px;
        margin-bottom: 24px;
        box-shadow: 0 20px 45px rgba(0, 0, 0, 0.35);
      }}
      .badge-row {{
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 12px;
      }}
      .badge {{
        display: inline-block;
        padding: 4px 10px;
        border-radius: 6px;
        font-size: 12px;
        font-weight: 600;
        background: rgba(56, 189, 248, 0.12);
        color: #7dd3fc;
        border: 1px solid rgba(56, 189, 248, 0.25);
      }}
      .count-badge {{
        display: inline-block;
        padding: 4px 10px;
        border-radius: 6px;
        font-size: 12px;
        font-weight: 600;
        background: rgba(16, 185, 129, 0.12);
        color: #6ee7b7;
        border: 1px solid rgba(16, 185, 129, 0.25);
      }}
      h1 {{ margin: 0 0 6px; font-size: 24px; font-weight: 600; color: #ffffff; }}
      .subtitle {{ margin: 0 0 18px; font-size: 14px; color: #94a3b8; }}
      .credits {{
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 10px 18px;
        padding-top: 14px;
        border-top: 1px solid rgba(255, 255, 255, 0.08);
        font-size: 13px;
        color: #cbd5e1;
      }}
      .credits strong {{ color: #ffffff; }}
      .credit-links {{ display: flex; flex-wrap: wrap; gap: 10px; }}
      .pill-link {{
        display: inline-block;
        padding: 5px 12px;
        border-radius: 6px;
        background: rgba(255, 255, 255, 0.04);
        border: 1px solid rgba(255, 255, 255, 0.12);
        color: #38bdf8;
        text-decoration: none;
        font-size: 12px;
        font-weight: 500;
      }}
      .pill-link:hover {{
        background: rgba(56, 189, 248, 0.14);
        border-color: rgba(56, 189, 248, 0.4);
      }}
      .table-card {{
        background: #101218;
        border: 1px solid rgba(255, 255, 255, 0.1);
        border-radius: 12px;
        overflow-x: auto;
      }}
      table {{ width: 100%; border-collapse: collapse; text-align: left; font-size: 13px; }}
      thead th {{
        padding: 13px 18px;
        font-size: 11px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: #94a3b8;
        background: rgba(255, 255, 255, 0.03);
        border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      }}
      tbody td {{
        padding: 14px 18px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.05);
        color: #cbd5e1;
      }}
      tbody tr:last-child td {{ border-bottom: none; }}
      tbody tr:hover {{ background: rgba(255, 255, 255, 0.025); }}
      .url-link {{
        color: #7dd3fc;
        text-decoration: none;
        font-weight: 500;
        word-break: break-all;
      }}
      .url-link:hover {{ text-decoration: underline; color: #bae6fd; }}
      .priority-pill {{
        display: inline-block;
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 600;
        background: rgba(14, 165, 233, 0.14);
        color: #7dd3fc;
      }}
      .freq-text {{ text-transform: capitalize; color: #94a3b8; }}
      .footer {{
        margin-top: 16px;
        display: flex;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
        font-size: 12px;
        color: #64748b;
      }}
      .footer a {{ color: #38bdf8; text-decoration: none; }}
      .footer a:hover {{ text-decoration: underline; }}
    </style>
  </head>
  <body>
    <div class="container">
      <div class="header-card">
        <div class="badge-row">
          <span class="badge">Sitemaps 0.9 Standard</span>
          <span class="count-badge">{url_count_label}</span>
        </div>
        <h1>{safe_project_name} - XML Sitemap</h1>
        <p class="subtitle">
          Public crawler index for
          <a class="url-link" href="{safe_site_url}" target="_blank" rel="noopener noreferrer">
            {safe_host}
          </a>.
          Private dashboard and internal API endpoints are excluded.
        </p>
        <div class="credits">
          <span>Engineered by <strong>Engr. Shah Abdul Mazid</strong> (AI &amp; ML Engineer)</span>
          <div class="credit-links">
            <a class="pill-link" href="https://shahabdulmazidezan.me" target="_blank" rel="noopener noreferrer">Portfolio</a>
            <a class="pill-link" href="https://github.com/Shah-Abdul-Mazid" target="_blank" rel="noopener noreferrer">GitHub</a>
            <a class="pill-link" href="https://linkedin.com/in/shahabdulmazid" target="_blank" rel="noopener noreferrer">LinkedIn</a>
            <a class="pill-link" href="/sitemap.xml?format=xml">Raw XML</a>
          </div>
        </div>
      </div>

      <div class="table-card">
        <table>
          <thead>
            <tr>
              <th>URL</th>
              <th>Priority</th>
              <th>Change Freq</th>
              <th>Last Modified</th>
            </tr>
          </thead>
          <tbody>{rows}
          </tbody>
        </table>
      </div>

      <div class="footer">
        <span>Generated for <a href="{safe_site_url}">{safe_project_name}</a></span>
        <span>Search crawlers automatically receive <code>application/xml</code></span>
      </div>
    </div>
  </body>
</html>"""


# ==========================================
# Stripe Sandbox Checkout & Webhook Routes
# ==========================================


def _get_stripe_config() -> Dict[str, str]:
    """Resolve Stripe Sandbox configuration lazily from environment variables."""
    return {
        "secret_key": (os.getenv("STRIPE_SECRET_KEY") or "").strip(),
        "webhook_secret": (os.getenv("STRIPE_WEBHOOK_SECRET") or "").strip(),
        "success_url": (os.getenv("STRIPE_SUCCESS_URL") or "").strip(),
        "cancel_url": (os.getenv("STRIPE_CANCEL_URL") or "").strip(),
        "business_tag": (os.getenv("BUSINESS_TAG") or "ezopy_mart_tech").strip() or "ezopy_mart_tech",
    }


async def _activate_stripe_subscription(
    db,
    user_id: str,
    customer_email: str,
    package_id: str,
    package_name: str,
) -> None:
    """Activate or extend a subscription in MongoDB for a verified Stripe payment."""
    now_utc = datetime.utcnow()
    sub_filter = (
        {"user_id": user_id, "product_id": package_id, "status": "ACTIVE"}
        if user_id
        else {"customer_email": customer_email, "product_id": package_id, "status": "ACTIVE"}
    )
    existing_sub = await db["subscriptions"].find_one(sub_filter)
    creds = (
        f"Product: {package_name}\n"
        f"Provider: {app_settings.PROJECT_NAME or 'Shopno Drishti Studio'}\n"
        f"License Token: EZ-VIP-{uuid.uuid4().hex[:10].upper()}\n"
        f"Authorized User: {customer_email}\n"
        f"Access Status: ACTIVE • Stripe Verified"
    )
    if existing_sub:
        new_end = existing_sub.get("end_date", now_utc) + timedelta(days=30)
        await db["subscriptions"].update_one(
            {"id": existing_sub["id"]},
            {
                "$set": {
                    "end_date": new_end,
                    "access_credentials": creds,
                    "status": "ACTIVE",
                    "product_title": package_name,
                }
            },
        )
    else:
        await db["subscriptions"].insert_one(
            {
                "id": str(uuid.uuid4()),
                "user_id": user_id,
                "customer_email": customer_email,
                "product_id": package_id,
                "product_title": package_name,
                "start_date": now_utc,
                "end_date": now_utc + timedelta(days=30),
                "status": "ACTIVE",
                "access_credentials": creds,
            }
        )


async def _process_stripe_checkout_session(
    session_obj: Dict[str, Any],
    business_tag: str,
) -> Dict[str, Any]:
    """
    Idempotently process a Stripe checkout.session.completed object:
    - Idempotent on stripe_session_id
    - Matches authenticated user's email with session.customer_details.email (case-insensitive)
    - Activates service if matched & paid; flags email_mismatch_review if mismatched
    """
    session_id = (session_obj.get("id") or "").strip()
    metadata = session_obj.get("metadata") or {}
    order_id = (
        metadata.get("order_id")
        or session_obj.get("client_reference_id")
        or session_id
        or f"STRIPE-{uuid.uuid4().hex[:8].upper()}"
    )
    amount_total = int(session_obj.get("amount_total") or 0)
    currency = (metadata.get("currency") or session_obj.get("currency") or "eur").upper()
    payment_status = (session_obj.get("payment_status") or "unpaid").strip().lower()
    payment_intent = session_obj.get("payment_intent") or ""

    customer_details = session_obj.get("customer_details") or {}
    paid_email = (customer_details.get("email") or session_obj.get("customer_email") or "").strip().lower()
    customer_name = customer_details.get("name") or "Stripe Customer"

    user_id = (metadata.get("userId") or "").strip()
    package_id = (metadata.get("packageId") or "").strip() or "stripe-package"
    package_name = (metadata.get("packageName") or "").strip() or "Studio Package"
    expected_email = (metadata.get("expected_email") or session_obj.get("customer_email") or "").strip().lower()

    if not app_settings.MONGODB_URI:
        is_match = bool(expected_email and paid_email and expected_email == paid_email)
        order_status = "VERIFIED" if (is_match and payment_status == "paid") else (
            "email_mismatch_review" if expected_email and paid_email and expected_email != paid_email else "PENDING"
        )
        orders_db[order_id] = {
            "order_id": order_id,
            "status": order_status,
            "stripe_session_id": session_id,
            "payment_status": payment_status,
            "amount_minor": amount_total,
            "currency": currency,
            "business": business_tag,
            "customer_email": paid_email,
            "account_email": expected_email,
            "paid_at": datetime.now(timezone.utc).isoformat(),
        }
        return {"order_id": order_id, "order_status": order_status, "idempotent": False}

    from app.core.database import get_database

    db = get_database()
    now_utc = datetime.utcnow()

    # Check idempotency by stripe_session_id
    existing_trx = None
    if session_id:
        existing_trx = await db["transactions"].find_one({"stripe_session_id": session_id})
    if not existing_trx:
        existing_trx = await db["transactions"].find_one({"order_id": order_id})

    if existing_trx and existing_trx.get("stripe_session_processed") == session_id and existing_trx.get("status") in (
        "VERIFIED",
        "email_mismatch_review",
        "REFUNDED",
    ):
        logger.info("Idempotent skip: Stripe session %s already processed.", session_id)
        return {
            "order_id": existing_trx.get("order_id", order_id),
            "order_status": existing_trx.get("status"),
            "idempotent": True,
            "mismatch_reason": existing_trx.get("mismatch_reason"),
        }

    # Resolve authenticated user email from DB if userId is present
    if user_id:
        user_doc = await db["users"].find_one({"id": user_id})
        if user_doc:
            expected_email = (user_doc.get("email") or expected_email).strip().lower()
            if not customer_name or customer_name == "Stripe Customer":
                customer_name = user_doc.get("full_name") or customer_name
    elif existing_trx:
        user_id = existing_trx.get("user_id") or ""
        expected_email = expected_email or (existing_trx.get("account_email") or existing_trx.get("customer_email") or "").strip().lower()

    if existing_trx:
        package_id = existing_trx.get("product_id") or package_id
        package_name = existing_trx.get("product_title") or package_name

    # Email matching check (case-insensitive)
    emails_match = False
    mismatch_reason = None
    if expected_email and paid_email:
        emails_match = expected_email == paid_email
        if not emails_match:
            mismatch_reason = (
                f"Authenticated account email ({expected_email}) does not match "
                f"Stripe checkout email ({paid_email})."
            )
    elif paid_email and not expected_email:
        expected_email = paid_email
        emails_match = True

    if emails_match and payment_status == "paid":
        order_status = "VERIFIED"
    elif expected_email and paid_email and not emails_match:
        order_status = "email_mismatch_review"
    else:
        order_status = "PENDING"

    trx_uuid = (existing_trx.get("id") if existing_trx else None) or str(uuid.uuid4())
    filter_query = {"stripe_session_id": session_id} if (existing_trx and existing_trx.get("stripe_session_id")) else {"order_id": order_id}

    await db["transactions"].update_one(
        filter_query,
        {
            "$set": {
                "id": trx_uuid,
                "order_id": order_id,
                "user_id": user_id,
                "account_email": expected_email,
                "customer_email": paid_email or expected_email,
                "customer_name": customer_name,
                "product_id": package_id,
                "product_title": package_name,
                "amount_bdt": round(amount_total / 100.0, 2),
                "amount_minor": amount_total,
                "currency": currency,
                "payment_method": "STRIPE",
                "payment_status": payment_status,
                "transaction_id": session_id or order_id,
                "stripe_session_id": session_id,
                "stripe_payment_intent_id": payment_intent,
                "stripe_session_processed": session_id,
                "status": order_status,
                "mismatch_reason": mismatch_reason,
                "business": business_tag,
                "updated_at": now_utc,
            },
            "$setOnInsert": {"created_at": now_utc, "memo_type": "BILL_PAYMENT"},
        },
        upsert=True,
    )

    if order_status == "VERIFIED":
        await _activate_stripe_subscription(
            db=db,
            user_id=user_id,
            customer_email=expected_email or paid_email,
            package_id=package_id,
            package_name=package_name,
        )
        logger.info("Stripe session %s VERIFIED & service activated for %s.", session_id, expected_email)
    elif order_status == "email_mismatch_review":
        logger.warning(
            "Stripe session %s flagged as email_mismatch_review: %s",
            session_id,
            mismatch_reason,
        )

    return {
        "order_id": order_id,
        "order_status": order_status,
        "payment_status": payment_status,
        "mismatch_reason": mismatch_reason,
        "idempotent": False,
    }


async def _process_stripe_refund(charge_obj: Dict[str, Any]) -> Dict[str, Any]:
    """Handle Stripe charge.refunded / refund events idempotently."""
    payment_intent = (charge_obj.get("payment_intent") or "").strip()
    is_full_refund = bool(charge_obj.get("refunded", True))
    if not app_settings.MONGODB_URI or not payment_intent:
        return {"updated": False}

    from app.core.database import get_database

    db = get_database()
    trx_doc = await db["transactions"].find_one({"stripe_payment_intent_id": payment_intent})
    if not trx_doc:
        return {"updated": False}

    now_utc = datetime.utcnow()
    await db["transactions"].update_one(
        {"id": trx_doc["id"]},
        {
            "$set": {
                "status": "REFUNDED",
                "payment_status": "refunded",
                "refunded_at": now_utc,
                "updated_at": now_utc,
            }
        },
    )

    if is_full_refund and trx_doc.get("user_id") and trx_doc.get("product_id"):
        await db["subscriptions"].update_many(
            {
                "user_id": trx_doc["user_id"],
                "product_id": trx_doc["product_id"],
                "status": "ACTIVE",
            },
            {"$set": {"status": "EXPIRED", "updated_at": now_utc}},
        )

    logger.info("Stripe refund processed for payment_intent=%s (order=%s).", payment_intent, trx_doc.get("order_id"))
    return {"updated": True, "order_id": trx_doc.get("order_id")}


@app.post("/api/checkout/stripe")
async def create_stripe_checkout_session(
    request: Request,
    payload: StripeCheckoutRequest,
    current_user: UserResponse = Depends(get_current_user),  # noqa: B008
):
    """Create an authenticated Stripe Checkout Session with customer_email & metadata."""
    if stripe is None:
        raise HTTPException(status_code=503, detail="Stripe SDK is not installed on the server.")

    cfg = _get_stripe_config()
    if not cfg["secret_key"]:
        raise HTTPException(status_code=503, detail="STRIPE_SECRET_KEY is not configured.")

    stripe.api_key = cfg["secret_key"]

    order_id = (payload.order_id or "").strip() or f"EZ-{uuid.uuid4().hex[:8].upper()}"
    raw_name = payload.item_name.strip()
    package_id = (payload.package_id or "").strip() or order_id
    currency_lower = (payload.currency or "eur").strip().lower()
    currency_upper = currency_lower.upper()
    user_email = current_user.email.strip().lower()

    frontend_origin = _resolve_origin(request, FRONTEND_URL)
    success_url = (
        cfg["success_url"]
        or f"{frontend_origin}/client-portal?payment=success&session_id={{CHECKOUT_SESSION_ID}}"
    )
    cancel_url = cfg["cancel_url"] or f"{frontend_origin}/packages?payment=cancel"

    try:
        session = stripe.checkout.Session.create(
            mode="payment",
            customer_email=user_email,
            line_items=[
                {
                    "price_data": {
                        "currency": currency_lower,
                        "product_data": {"name": raw_name},
                        "unit_amount": payload.amount_minor,
                    },
                    "quantity": 1,
                }
            ],
            client_reference_id=order_id,
            metadata={
                "business": cfg["business_tag"],
                "order_id": order_id,
                "userId": current_user.id,
                "packageId": package_id,
                "packageName": raw_name,
                "currency": currency_upper,
                "expected_email": user_email,
            },
            success_url=success_url,
            cancel_url=cancel_url,
        )
    except Exception as exc:
        logger.error("Stripe Checkout Session creation failed: %s", exc)
        raise HTTPException(status_code=400, detail=f"Stripe checkout error: {str(exc)}")

    orders_db[order_id] = {
        "order_id": order_id,
        "item_name": raw_name,
        "amount_minor": payload.amount_minor,
        "currency": currency_upper,
        "stripe_session_id": session.id,
        "status": "PENDING",
        "business": cfg["business_tag"],
        "user_id": current_user.id,
        "account_email": user_email,
    }

    if app_settings.MONGODB_URI:
        try:
            from app.core.database import get_database

            db = get_database()
            now_utc = datetime.utcnow()
            await db["transactions"].update_one(
                {"order_id": order_id},
                {
                    "$set": {
                        "id": str(uuid.uuid4()),
                        "order_id": order_id,
                        "user_id": current_user.id,
                        "account_email": user_email,
                        "customer_email": user_email,
                        "customer_name": current_user.full_name,
                        "product_id": package_id,
                        "product_title": raw_name,
                        "amount_bdt": round(payload.amount_minor / 100.0, 2),
                        "amount_minor": payload.amount_minor,
                        "currency": currency_upper,
                        "payment_method": "STRIPE",
                        "payment_status": "unpaid",
                        "transaction_id": session.id,
                        "stripe_session_id": session.id,
                        "memo_type": "BILL_PAYMENT",
                        "status": "PENDING",
                        "business": cfg["business_tag"],
                        "created_at": now_utc,
                        "updated_at": now_utc,
                    }
                },
                upsert=True,
            )
        except Exception as db_err:
            logger.warning("Could not pre-persist Stripe PENDING order %s: %s", order_id, db_err)

    return {
        "status": "SUCCESS",
        "checkout_url": session.url,
        "session_id": session.id,
        "order_id": order_id,
        "currency": currency_upper,
        "amount_minor": payload.amount_minor,
    }


@app.get("/api/checkout/stripe/verify-session")
async def verify_stripe_session(
    session_id: str = Query(..., min_length=1),
    current_user: UserResponse = Depends(get_current_user),  # noqa: B008
):
    """Retrieve a Stripe Checkout Session on return and idempotently verify/activate."""
    if stripe is None:
        raise HTTPException(status_code=503, detail="Stripe SDK is not installed on the server.")
    cfg = _get_stripe_config()
    if not cfg["secret_key"]:
        raise HTTPException(status_code=503, detail="STRIPE_SECRET_KEY is not configured.")

    stripe.api_key = cfg["secret_key"]
    try:
        session_obj = stripe.checkout.Session.retrieve(session_id)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Unable to retrieve Stripe session: {exc}")

    result = await _process_stripe_checkout_session(dict(session_obj), cfg["business_tag"])
    return {"status": "SUCCESS", **result}


@app.post("/api/webhooks/stripe", include_in_schema=False)
async def stripe_webhook(request: Request):
    """Verify Stripe webhook signature and fulfill/refund checkout sessions idempotently."""
    if stripe is None:
        raise HTTPException(status_code=503, detail="Stripe SDK is not installed on the server.")

    cfg = _get_stripe_config()
    if not cfg["webhook_secret"]:
        raise HTTPException(status_code=503, detail="STRIPE_WEBHOOK_SECRET is not configured.")

    raw_payload = await request.body()
    sig_header = request.headers.get("stripe-signature") or request.headers.get("Stripe-Signature")
    if not sig_header:
        raise HTTPException(status_code=400, detail="Missing Stripe-Signature header.")

    try:
        event = stripe.Webhook.construct_event(
            payload=raw_payload,
            sig_header=sig_header,
            secret=cfg["webhook_secret"],
        )
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid Stripe webhook payload.")
    except Exception as exc:
        logger.warning("Stripe webhook signature verification failed: %s", exc)
        raise HTTPException(status_code=400, detail="Invalid Stripe webhook signature.")

    event_id = event.get("id")
    event_type = event.get("type")

    # Idempotency guard on Stripe event ID
    if app_settings.MONGODB_URI and event_id:
        try:
            from app.core.database import get_database

            db = get_database()
            existing_evt = await db["stripe_webhook_events"].find_one({"event_id": event_id})
            if existing_evt:
                return {"status": "already_processed", "event_id": event_id, "event_type": event_type}
            await db["stripe_webhook_events"].insert_one(
                {"event_id": event_id, "event_type": event_type, "received_at": datetime.utcnow()}
            )
        except Exception as evt_err:
            logger.debug("Stripe event idempotency log skipped/duplicate: %s", evt_err)

    if event_type in ("checkout.session.completed", "checkout.session.async_payment_succeeded"):
        session_obj = (event.get("data") or {}).get("object") or {}
        metadata = session_obj.get("metadata") or {}
        if metadata.get("business") and metadata.get("business") != cfg["business_tag"]:
            logger.info(
                "Ignoring Stripe %s for mismatched business=%r",
                event_type,
                metadata.get("business"),
            )
            return {"status": "ignored", "reason": "business tag mismatch"}

        result = await _process_stripe_checkout_session(session_obj, cfg["business_tag"])
        return {"status": "success", "event_type": event_type, **result}

    if event_type == "charge.refunded":
        charge_obj = (event.get("data") or {}).get("object") or {}
        result = await _process_stripe_refund(charge_obj)
        return {"status": "success", "event_type": event_type, **result}

    return {"status": "received", "event_type": event_type}


@app.get("/sitemap.xml")
async def get_sitemap(request: Request, format: Optional[str] = Query(default=None)):
    """Serve styled HTML sitemap to browsers and raw XML to search crawlers or ?format=xml."""
    routes = _get_public_sitemap_routes()
    accept = request.headers.get("accept", "")
    user_agent = request.headers.get("user-agent", "")
    is_crawler = bool(_CRAWLER_UA_RE.search(user_agent))

    if format != "xml" and not is_crawler and "text/html" in accept:
        return Response(
            content=_build_sitemap_html(routes),
            media_type="text/html; charset=utf-8",
            headers=_SITEMAP_CACHE_HEADERS,
        )

    return Response(
        content=_build_sitemap_xml(routes),
        media_type="application/xml; charset=utf-8",
        headers=_SITEMAP_CACHE_HEADERS,
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
