"""Step-by-step onboarding endpoints (autosaved, resumable)."""
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_profile, get_current_user
from app.models import Profile, User
from app.schemas import OnboardingProgressOut, OnboardingStepIn
from app.services import onboarding as svc

router = APIRouter(prefix="/onboarding", tags=["onboarding"])


def _progress(db: Session, user: User, profile: Profile) -> dict:
    return svc.progress(db, user, profile)


@router.get("/progress", response_model=OnboardingProgressOut)
def get_progress(user: User = Depends(get_current_user), profile: Profile = Depends(get_current_profile), db: Session = Depends(get_db)):
    return _progress(db, user, profile)


@router.post("/steps", response_model=OnboardingProgressOut)
def save_step(body: OnboardingStepIn, user: User = Depends(get_current_user), profile: Profile = Depends(get_current_profile), db: Session = Depends(get_db)):
    """Validate one step and persist it immediately."""
    svc.apply_step(db, user, profile, body.step, body.data)
    db.commit()
    return _progress(db, user, profile)


@router.post("/complete", response_model=OnboardingProgressOut)
def complete(user: User = Depends(get_current_user), profile: Profile = Depends(get_current_profile), db: Session = Depends(get_db)):
    """Finish onboarding. Re-checks everything server-side (including >= 1 stored video)."""
    svc.complete_onboarding(db, user, profile)
    db.commit()
    return _progress(db, user, profile)
