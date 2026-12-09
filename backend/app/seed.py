"""Seed data.

    python -m app.seed                 # skill catalogue + fictional demo community
    python -m app.seed --catalogue     # only the skill catalogue (safe in any environment)
    python -m app.seed --reset-demo    # delete previously seeded demo accounts, then re-seed

Everything created for the demo community is FICTIONAL and clearly marked:
  * users.is_demo = true and emails end in @demo.skillcircle.local
  * photos are generated initials avatars, videos are generated placeholder clips (not real people)
  * the frontend shows a "Demo account" badge for these profiles
The demo password is printed at the end. Never run the demo seed against a production database.
"""
import argparse
import shutil
import subprocess
import sys
import tempfile
from datetime import UTC, date, datetime
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from sqlalchemy import select

from app import constants as C
from app.config import get_settings
from app.db import SessionLocal
from app.models import Profile, Skill, SkillVideo, User, UserPreferences, UserSkill
from app.security import hash_password
from app.services.media import store_photo, store_video
from app.services.skills import SkillInput, get_or_create_skill, set_user_skills, slugify
from app.storage import delete_keys

DEMO_DOMAIN = "demo.skillcircle.local"
DEMO_PASSWORD = "DemoPass-2026!"

BLR = (12.9716, 77.5946)  # Bengaluru
DEL = (28.6139, 77.2090)  # Delhi
BOM = (19.0760, 72.8777)  # Mumbai


def jitter(base, dlat, dlng):
    return round(base[0] + dlat, 5), round(base[1] + dlng, 5)


# (name, pronouns, bio, offers[(skill, level, note)], wants[skill], location(lat,lng,label)|None, format, availability, colour)
DEMO_PEOPLE = [
    ("Meera Iyer", "she/her", "Street and portrait photographer. I love golden-hour walks and teaching people to really see light.",
     [("Photography", "advanced", "Portraits, composition, editing in Lightroom")], ["Tattoo art", "Painting"],
     (*jitter(BLR, 0.010, 0.012), "Indiranagar, Bengaluru"), "both", ["weekday_evenings", "weekends"], "#2f6b4f"),
    ("Kabir Malhotra", "he/him", "Tattoo artist building a fresh portfolio. Happy to trade ink knowledge for a good photographer's eye.",
     [("Tattoo art", "expert", "Fine-line and blackwork, design basics")], ["Photography", "Portfolio building"],
     (*jitter(BLR, -0.020, 0.018), "Koramangala, Bengaluru"), "in_person", ["weekends"], "#e0654f"),
    ("Anika Rao", "she/they", "Illustrator who wants to move more. I'll teach you to draw characters; teach me to dance!",
     [("Illustration", "advanced", "Character design, Procreate"), ("Sketching", "expert", None)], ["Dance", "Hip hop dance"],
     (*jitter(BLR, 0.035, -0.010), "Malleshwaram, Bengaluru"), "both", ["weekday_evenings"], "#8a78b8"),
    ("Dev Nair", "he/him", "Skateboarder for 12 years and a beginner guitarist. Let's swap kickflips for chords.",
     [("Skateboarding", "expert", "Beginners welcome, bring a helmet")], ["Guitar"],
     (*jitter(BLR, -0.045, -0.020), "JP Nagar, Bengaluru"), "in_person", ["weekends", "weekday_afternoons"], "#d9922e"),
    ("Sara Khan", "she/her", "Self-taught guitarist and songwriter. Looking for someone to help me put my music online.",
     [("Guitar", "advanced", "Chords, fingerstyle, writing songs"), ("Singing", "intermediate", None)], ["Web development", "Music production"],
     (*jitter(BLR, 0.060, 0.030), "Hebbal, Bengaluru"), "both", ["weekday_evenings", "weekends"], "#3b7d9c"),
    ("Rohan Das", "he/him", "Front-end developer by day, potter by weekend. Teach me wheel throwing, I'll build your site.",
     [("Web development", "expert", "React, portfolios for artists"), ("UI/UX design", "advanced", None)], ["Pottery", "Photography"],
     (*jitter(BLR, -0.010, 0.050), "Whitefield, Bengaluru"), "both", ["weekday_evenings"], "#4a5f8f"),
    ("Tara Menon", "she/her", "Classical dancer (Bharatanatyam) and yoga teacher. Curious about illustration and drawing.",
     [("Bharatanatyam", "expert", "Basics and expression"), ("Yoga", "advanced", None)], ["Illustration", "Sketching"],
     (*jitter(BLR, 0.0, -0.040), "Jayanagar, Bengaluru"), "in_person", ["weekday_mornings", "weekends"], "#b5527a"),
    ("Imran Sheikh", "he/him", "Home baker and coffee nerd. I trade sourdough lessons for Hindi-to-English writing help.",
     [("Baking", "advanced", "Sourdough, breads"), ("Coffee brewing", "intermediate", None)], ["Creative writing", "Photography"],
     (*jitter(BLR, 0.025, 0.045), "HSR Layout, Bengaluru"), "in_person", ["weekends"], "#a0673a"),
    ("Priya Kulkarni", "she/her", "Music producer and DJ. Online sessions only, happy to share Ableton tips.",
     [("Music production", "advanced", "Ableton, mixing"), ("DJing", "intermediate", None)], ["Video editing", "Graphic design"],
     None, "online", ["weekday_evenings", "flexible"], "#6a4c93"),
    ("Neel Joshi", "they/them", "Poet and spoken-word performer. Looking for a video editor to help with my first reel.",
     [("Poetry", "advanced", "Spoken word, finding your voice"), ("Public speaking", "intermediate", None)], ["Video editing", "Guitar"],
     (*jitter(BLR, -0.030, 0.035), "BTM Layout, Bengaluru"), "both", ["weekday_evenings", "weekends"], "#2e8b7a"),
    ("Aditi Verma", "she/her", "Video editor and colourist. I'd love to learn tattoo flash design or calligraphy in return.",
     [("Video editing", "expert", "Premiere, DaVinci Resolve"), ("Graphic design", "advanced", None)], ["Calligraphy", "Tattoo art"],
     (*jitter(DEL, 0.012, -0.008), "Hauz Khas, Delhi"), "both", ["weekday_evenings"], "#c2503d"),
    ("Arjun Pillai", "he/him", "Rock climbing coach. Show me how to cook proper biryani and I'll get you on the wall.",
     [("Rock climbing", "expert", "Indoor bouldering and lead"), ("Hiking", "advanced", None)], ["Indian cooking", "Baking"],
     (*jitter(BOM, 0.010, 0.010), "Andheri, Mumbai"), "in_person", ["weekends"], "#557a46"),
    ("Lena Fernandes", "she/her", "Spanish tutor and language lover. Online lessons in exchange for Tamil or Bengali practice.",
     [("Spanish", "expert", "Conversation and grammar"), ("French", "intermediate", None)], ["Tamil", "Bengali"],
     None, "online", ["weekday_mornings", "flexible"], "#d17a22"),
]


def seed_catalogue(db) -> int:
    created = 0
    for category, names in C.SEED_SKILLS.items():
        for name in names:
            slug = slugify(name)
            if db.scalar(select(Skill.id).where(Skill.slug == slug)) is None:
                db.add(Skill(name=name, slug=slug, category=category, is_custom=False))
                created += 1
    db.flush()
    return created


# ----------------------------------------------------------------- generated placeholder media
def _font(size: int):
    for path in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf"):
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def make_avatar(path: Path, name: str, colour: str) -> None:
    img = Image.new("RGB", (640, 640), colour)
    d = ImageDraw.Draw(img)
    parts = name.split()
    text = (parts[0][0] + (parts[1][0] if len(parts) > 1 else "")).upper()
    f = _font(240)
    box = d.textbbox((0, 0), text, font=f)
    d.text(((640 - (box[2] - box[0])) / 2 - box[0], (640 - (box[3] - box[1])) / 2 - box[1]), text, font=f, fill="#fffaf0")
    img.save(path, "PNG")


def make_demo_video(path: Path, label: str, colour: str) -> bool:
    """A 4 second placeholder clip (colour card with text). Requires ffmpeg; returns False if unavailable."""
    if not shutil.which("ffmpeg"):
        return False
    font = next((p for p in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf") if Path(p).exists()), None)
    safe = label.replace(":", " ").replace("'", "")
    vf = "format=yuv420p"
    if font:
        vf = (f"drawtext=fontfile={font}:text='DEMO CLIP':fontcolor=white:fontsize=22:x=24:y=20,"
              f"drawtext=fontfile={font}:text='{safe}':fontcolor=white:fontsize=40:x=(w-text_w)/2:y=(h-text_h)/2,"
              f"drawtext=fontfile={font}:text='Placeholder video - not a real person':fontcolor=white@0.85:fontsize=20:x=(w-text_w)/2:y=h-50,format=yuv420p")
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", f"color=c={colour}:s=640x360:r=24:d=4",
           "-vf", vf, "-c:v", "libx264", "-preset", "veryfast", "-crf", "30", "-movflags", "+faststart", str(path)]
    return subprocess.run(cmd, capture_output=True, timeout=60).returncode == 0 and path.exists()


# ----------------------------------------------------------------- demo community
def delete_demo_users(db) -> int:
    from app.models import ProfileMedia

    users = db.scalars(select(User).where(User.is_demo.is_(True))).all()
    for u in users:
        keys = []
        for m in db.scalars(select(ProfileMedia).where(ProfileMedia.user_id == u.id)):
            keys += [m.storage_key, m.preview_key, m.thumb_key]
        delete_keys([k for k in keys if k])
        db.delete(u)
    db.flush()
    return len(users)


def seed_demo(db) -> int:
    if not shutil.which("ffmpeg"):
        print("  ! ffmpeg not found: demo accounts need a video to be 'complete', so none were created.", file=sys.stderr)
        return 0
    pw_hash = hash_password(DEMO_PASSWORD)
    made = 0
    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        for name, pronouns, bio, offers, wants, loc, fmt, avail, colour in DEMO_PEOPLE:
            email = f"{name.split()[0].lower()}@{DEMO_DOMAIN}"
            if db.scalar(select(User.id).where(User.email_normalized == email)):
                continue
            user = User(email=email, email_normalized=email, password_hash=pw_hash, is_demo=True)
            user.preferences = UserPreferences(show_pronouns=True)
            profile = Profile(
                display_name=name, date_of_birth=date(1994, 6, 15), age_confirmed=True, pronouns=pronouns, bio=bio,
                exchange_format=fmt, availability=avail, interests=["community", "learning by doing"],
                learning_arrangements="Short sessions, relaxed pace, in a public place if we meet in person.",
                latitude=loc[0] if loc else None, longitude=loc[1] if loc else None,
                location_label=loc[2] if loc else None, discovery_radius_km=50,
                onboarding_completed=True, onboarding_completed_at=datetime.now(UTC),
                completed_steps=[m["key"] for m in __import__("app.schemas", fromlist=["STEP_META"]).STEP_META],
            )
            user.profile = profile
            db.add(user)
            db.flush()
            set_user_skills(db, user.id, "offer", [SkillInput(s, lvl, note) for s, lvl, note in offers])
            set_user_skills(db, user.id, "want", [SkillInput(w) for w in wants])

            avatar = tmp_dir / "a.png"
            make_avatar(avatar, name, colour)
            photo = store_photo(db, user.id, avatar, "demo-avatar.png", "image/png", avatar.stat().st_size, is_demo=True)
            profile.photo_media_id = photo.id

            clip = tmp_dir / "v.mp4"
            if not make_demo_video(clip, f"{offers[0][0]} demo", colour.lstrip("#")):
                print(f"  ! could not render demo video for {name}; skipping this account", file=sys.stderr)
                db.delete(user)
                db.flush()
                continue
            video = store_video(db, user.id, clip, "demo-clip.mp4", "video/mp4", clip.stat().st_size, is_demo=True)
            sv = SkillVideo(user_id=user.id, media_id=video.id, caption=f"Demo clip: a quick intro to {offers[0][0].lower()} (generated placeholder)", visibility="public")
            sv.skills = [get_or_create_skill(db, offers[0][0])]
            db.add(sv)
            made += 1
            print(f"  + {name} <{email}>")
    return made


def main() -> None:
    ap = argparse.ArgumentParser(description="Seed SkillCircle")
    ap.add_argument("--catalogue", action="store_true", help="only seed the skill catalogue")
    ap.add_argument("--reset-demo", action="store_true", help="remove existing demo accounts first")
    args = ap.parse_args()
    s = get_settings()
    if s.is_production and not args.catalogue:
        sys.exit("Refusing to seed demo accounts in production. Use --catalogue.")
    with SessionLocal() as db:
        print(f"Skill catalogue: {seed_catalogue(db)} new skills")
        if not args.catalogue:
            if args.reset_demo:
                print(f"Removed {delete_demo_users(db)} existing demo accounts")
            n = seed_demo(db)
            print(f"Demo community: {n} fictional accounts created")
            if n:
                print(f"\nDemo login: any <firstname>@{DEMO_DOMAIN} (e.g. meera@{DEMO_DOMAIN}) / {DEMO_PASSWORD}")
        db.commit()


if __name__ == "__main__":
    main()
