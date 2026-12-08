from secrets import token_urlsafe
from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings
from typing import List, Optional

DEMO_TENANT_ID = "tenant-aura-enterprise-001"


def is_private_signing_key(key: str) -> bool:
    return len(key) >= 32 and not key.startswith("aura_super_secret_")

class Settings(BaseSettings):
    PROJECT_NAME: str = "AURA Restaurant OS - Enterprise Multi-Tenant Platform"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api/v1"
    
    # Environment
    ENVIRONMENT: str = "development"
    DEBUG: bool = True
    SECRET_KEY: str = ""
    REFRESH_SECRET_KEY: str = ""
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 # 24 hours
    REFRESH_TOKEN_EXPIRE_DAYS: int = 30
    
    # Database (MongoDB)
    MONGO_URI: str = "mongodb://localhost:27017"
    MONGO_DB_NAME: str = "restaurant_os_db"
    
    # Redis
    REDIS_URL: str = "redis://localhost:6379/0"
    USE_IN_MEMORY_REDIS_FALLBACK: bool = True
    USE_IN_MEMORY_DB_FALLBACK: bool = True
    
    # CORS
    CORS_ORIGINS: List[str] = ["*"]
    
    # Storage & Uploads
    UPLOAD_DIR: str = "uploads"
    MAX_FILE_SIZE_MB: int = 10
    
    # AI Assistant
    AI_ENABLED: bool = True
    AI_MODEL: str = "gemini-pro"

    @field_validator("DEBUG", mode="before")
    @classmethod
    def accept_debug_log_levels(cls, value):
        # Some development shells set DEBUG to a logging level.
        if isinstance(value, str):
            level = value.strip().upper()
            if level in {"TRACE", "DEBUG"}:
                return True
            if level in {"INFO", "WARN", "WARNING", "ERROR", "CRITICAL", "FATAL"}:
                return False
        return value

    @property
    def demo_accounts_enabled(self) -> bool:
        return self.ENVIRONMENT == "development"

    @model_validator(mode="after")
    def require_private_signing_keys(self):
        if self.demo_accounts_enabled:
            if not is_private_signing_key(self.SECRET_KEY):
                self.SECRET_KEY = token_urlsafe(48)
            if not is_private_signing_key(self.REFRESH_SECRET_KEY) or self.REFRESH_SECRET_KEY == self.SECRET_KEY:
                self.REFRESH_SECRET_KEY = token_urlsafe(48)
        else:
            keys = {self.SECRET_KEY, self.REFRESH_SECRET_KEY}
            if len(keys) != 2 or not all(is_private_signing_key(key) for key in keys):
                raise ValueError("Set distinct private SECRET_KEY and REFRESH_SECRET_KEY values of at least 32 characters.")
        return self
    
    class Config:
        env_file = ".env"
        case_sensitive = True

settings = Settings()
