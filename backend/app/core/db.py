import logging
import socket
import psycopg2
from psycopg2.pool import ThreadedConnectionPool
from psycopg2 import OperationalError
from psycopg2.extras import RealDictCursor
from contextlib import contextmanager
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from app.core.config import settings

logger = logging.getLogger("healthlens.db")

# Global connection pool instance
db_pool = None
last_db_error: str | None = None


def _inject_hostaddr_ipv4(dsn: str) -> str | None:
    """
    Resolves the database hostname to IPv4 and injects hostaddr into the DSN.
    This avoids Windows/ISP environments where IPv6 routing is unavailable.
    """
    try:
        parsed = urlsplit(dsn)
        hostname = parsed.hostname
        if not hostname:
            return None

        query_pairs = parse_qsl(parsed.query, keep_blank_values=True)
        if any(key == "hostaddr" for key, _ in query_pairs):
            return dsn

        ipv4_info = socket.getaddrinfo(hostname, parsed.port or 5432, socket.AF_INET, socket.SOCK_STREAM)
        if not ipv4_info:
            return None

        ipv4_address = ipv4_info[0][4][0]
        query_pairs.append(("hostaddr", ipv4_address))

        resolved_dsn = urlunsplit((
            parsed.scheme,
            parsed.netloc,
            parsed.path,
            urlencode(query_pairs),
            parsed.fragment,
        ))
        logger.info("Resolved database host %s to IPv4 %s for connection fallback.", hostname, ipv4_address)
        return resolved_dsn
    except Exception as exc:
        logger.warning("Unable to resolve IPv4 database fallback: %s", exc)
        return None

def init_db_pool():
    """
    Initializes a ThreadedConnectionPool using the settings.DATABASE_URL.
    """
    global db_pool, last_db_error
    if db_pool is None:
        try:
            logger.info("Initializing ThreadedConnectionPool (5 min, 20 max connections)...")
            db_pool = ThreadedConnectionPool(
                minconn=5,
                maxconn=20,
                dsn=settings.DATABASE_URL
            )
            last_db_error = None
            logger.info("Database connection pool initialized successfully.")
        except OperationalError as e:
            logger.warning("Primary database pool initialization failed: %s", e)
            fallback_dsn = _inject_hostaddr_ipv4(settings.DATABASE_URL)
            if not fallback_dsn:
                logger.error(f"Failed to initialize database connection pool: {str(e)}")
                raise e

            try:
                logger.info("Retrying database pool initialization with IPv4 hostaddr fallback...")
                db_pool = ThreadedConnectionPool(
                    minconn=5,
                    maxconn=20,
                    dsn=fallback_dsn
                )
                last_db_error = None
                logger.info("Database connection pool initialized successfully using IPv4 fallback.")
            except Exception as retry_error:
                last_db_error = str(retry_error)
                logger.error(f"Failed to initialize database connection pool: {str(retry_error)}")
                raise retry_error
        except Exception as e:
            last_db_error = str(e)
            logger.error(f"Failed to initialize database connection pool: {str(e)}")
            raise e

def close_db_pool():
    """
    Gracefully closes all connections in the pool.
    """
    global db_pool
    if db_pool is not None:
        try:
            logger.info("Closing all pooled database connections...")
            db_pool.closeall()
            db_pool = None
            logger.info("Database connection pool closed successfully.")
        except Exception as e:
            logger.error(f"Error while closing database connection pool: {str(e)}")


def is_db_available() -> bool:
    return db_pool is not None

@contextmanager
def get_db_connection():
    """
    Context manager to borrow a database connection from the pool.
    Automatically releases it back to the pool after use.
    """
    global db_pool
    if db_pool is None:
        # Fallback initializer if app lifespan events did not run (e.g. in standalone scripts)
        init_db_pool()
        
    conn = db_pool.getconn()
    try:
        yield conn
    finally:
        db_pool.putconn(conn)

@contextmanager
def get_db_cursor(commit=False):
    """
    Context manager to fetch a database cursor from a pooled connection.
    Uses RealDictCursor to return query results as dictionaries.
    Automatically handles commits and rollbacks on errors.
    """
    with get_db_connection() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            try:
                yield cur
                if commit:
                    conn.commit()
            except Exception as e:
                conn.rollback()
                raise e
