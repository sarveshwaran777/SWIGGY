from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "CampusPass API"
    environment: str = "development"
    debug: bool = True
    secret_key: str = "change-me-in-production"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 7
    database_url: str = "sqlite:///./campuspass.db"
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000,https://splendid-caramel-941d90.netlify.app"
    swiggy_mock_mode: bool = True
    swiggy_food_mcp_url: str = "https://mcp.swiggy.com/food"
    swiggy_client_id: str = ""
    swiggy_client_secret: str = ""
    swiggy_redirect_uri: str = "http://localhost:3000/swiggy/callback"

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
