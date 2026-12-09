"""Option lists shared by validation and exposed to the frontend through GET /api/config."""

GENDER_OPTIONS = [
    ("woman", "Woman"),
    ("man", "Man"),
    ("non_binary", "Non-binary"),
    ("genderqueer", "Genderqueer"),
    ("agender", "Agender"),
    ("trans_woman", "Trans woman"),
    ("trans_man", "Trans man"),
    ("self_describe", "Describe in my own words"),
    ("prefer_not_to_say", "Prefer not to say"),
]

SEXUALITY_OPTIONS = [
    ("straight", "Straight"),
    ("gay", "Gay"),
    ("lesbian", "Lesbian"),
    ("bisexual", "Bisexual"),
    ("pansexual", "Pansexual"),
    ("asexual", "Asexual"),
    ("queer", "Queer"),
    ("questioning", "Questioning"),
    ("self_describe", "Describe in my own words"),
    ("prefer_not_to_say", "Prefer not to say"),
]

PRONOUN_OPTIONS = [
    ("she/her", "she/her"),
    ("he/him", "he/him"),
    ("they/them", "they/them"),
    ("she/they", "she/they"),
    ("he/they", "he/they"),
    ("any", "any pronouns"),
    ("custom", "Use my own"),
]

AVAILABILITY_OPTIONS = [
    ("weekday_mornings", "Weekday mornings"),
    ("weekday_afternoons", "Weekday afternoons"),
    ("weekday_evenings", "Weekday evenings"),
    ("weekends", "Weekends"),
    ("flexible", "Flexible / by arrangement"),
]

EXCHANGE_FORMATS = [("in_person", "In person"), ("online", "Online"), ("both", "Both")]
SKILL_LEVELS = [("beginner", "Beginner"), ("intermediate", "Intermediate"), ("advanced", "Advanced"), ("expert", "Expert")]
REPORT_REASONS = [
    ("harassment", "Harassment or bullying"),
    ("spam", "Spam or promotion"),
    ("fake_profile", "Fake or misleading profile"),
    ("inappropriate_content", "Inappropriate content"),
    ("unsafe_behavior", "Unsafe behaviour"),
    ("other", "Something else"),
]
FEEDBACK_CATEGORIES = [("idea", "An idea"), ("bug", "Something is broken"), ("praise", "Something I love"), ("safety", "A safety concern"), ("other", "Other")]

SKILL_CATEGORIES = [
    ("arts", "Visual arts & design"),
    ("music", "Music"),
    ("performance", "Dance & performance"),
    ("sports", "Sports & outdoors"),
    ("tech", "Tech & digital"),
    ("language", "Languages"),
    ("craft", "Crafts & making"),
    ("food", "Food & cooking"),
    ("wellness", "Wellness & movement"),
    ("writing", "Writing & storytelling"),
    ("other", "Other"),
]

# Starter catalogue. Users can also add their own skills (stored with is_custom = true).
SEED_SKILLS: dict[str, list[str]] = {
    "arts": ["Photography", "Tattoo art", "Painting", "Illustration", "Graphic design", "Sketching", "Video editing", "Calligraphy", "Sculpture", "Portfolio building"],
    "music": ["Guitar", "Piano", "Singing", "Drums", "Music production", "Ukulele", "Violin", "DJing"],
    "performance": ["Dance", "Hip hop dance", "Bharatanatyam", "Acting", "Stand-up comedy", "Theatre", "Beatboxing"],
    "sports": ["Skateboarding", "Rock climbing", "Cycling", "Swimming", "Football", "Cricket", "Badminton", "Running", "Hiking"],
    "tech": ["Web development", "Python", "UI/UX design", "Data analysis", "App development", "3D modelling", "Electronics"],
    "language": ["Hindi", "English", "Spanish", "French", "Japanese", "Sign language", "Tamil", "Bengali"],
    "craft": ["Pottery", "Woodworking", "Knitting", "Embroidery", "Jewellery making", "Sewing", "Resin art"],
    "food": ["Baking", "Indian cooking", "Coffee brewing", "Vegan cooking"],
    "wellness": ["Yoga", "Meditation", "Fitness coaching", "Martial arts"],
    "writing": ["Creative writing", "Poetry", "Screenwriting", "Public speaking", "Journalism"],
}
