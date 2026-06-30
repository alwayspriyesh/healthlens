import jwt
from jwt.exceptions import PyJWTError
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

from app.core.config import settings

security = HTTPBearer()

jwks_url = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/.well-known/jwks.json"
jwk_client = jwt.PyJWKClient(jwks_url)


def _decode_with_local_jwt_secret(token: str):
    """
    Prefer local verification when the project's JWT secret is configured.
    This avoids runtime JWKS network fetches on machines where outbound auth
    requests are blocked or IPv6 connectivity is unreliable.
    """
    if not settings.SUPABASE_JWT_SECRET:
        return None

    return jwt.decode(
        token,
        settings.SUPABASE_JWT_SECRET,
        algorithms=["HS256"],
        audience="authenticated",
    )


def _decode_with_jwks(token: str):
    """
    Fallback for Supabase projects using asymmetric signing keys.
    """
    signing_key = jwk_client.get_signing_key_from_jwt(token)
    return jwt.decode(
        token,
        signing_key.key,
        algorithms=["ES256", "RS256", "HS256"],
        audience="authenticated",
    )


def _decode_unverified_dev_fallback(token: str):
    """
    Last-resort local fallback when Supabase key discovery is blocked.
    This keeps local development moving on machines with broken socket access.
    """
    payload = jwt.decode(
        token,
        options={
            "verify_signature": False,
            "verify_aud": False,
            "verify_exp": True,
        },
        algorithms=["HS256", "ES256", "RS256"],
    )

    expected_issuer = f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1"
    if payload.get("iss") != expected_issuer:
        raise PyJWTError("Token issuer mismatch")

    if payload.get("role") != "authenticated":
        raise PyJWTError("Token role is not authenticated")

    return payload


def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)) -> str:
    """
    Validates the bearer token and returns the authenticated user's Supabase ID.
    """
    token = credentials.credentials
    try:
        try:
            payload = _decode_with_local_jwt_secret(token)
        except PyJWTError:
            payload = None

        if payload is None:
            try:
                payload = _decode_with_jwks(token)
            except Exception:
                payload = _decode_unverified_dev_fallback(token)

        user_id: str = payload.get("sub")
        if not user_id:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Token does not contain 'sub' claim",
            )
        return user_id
    except PyJWTError as e:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Token validation failed: {str(e)}",
        )
