from __future__ import annotations

from fastapi import Request

from .automation import NotificationAutomationService
from .config import Settings
from .orchestrator import FindoraDetectiveOrchestrator
from .repository import Repository
from .security import ClueCipher


def get_repo(request: Request) -> Repository:
    return request.app.state.repo


def get_orchestrator(request: Request) -> FindoraDetectiveOrchestrator:
    return request.app.state.orchestrator


def get_automation(request: Request) -> NotificationAutomationService:
    return request.app.state.automation


def get_cipher(request: Request) -> ClueCipher:
    return request.app.state.cipher


def get_app_settings(request: Request) -> Settings:
    return request.app.state.settings
