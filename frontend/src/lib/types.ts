export interface Skill { id: number; name: string; slug: string; category: string }
export interface UserSkill { skill: Skill; level: string | null; description: string | null }
export interface Verification { status: "unverified" | "pending" | "verified" | "failed"; provider: string | null; is_simulated: boolean; verified_at: string | null; note?: string | null; can_simulate_result?: boolean }
export interface Video { id: string; caption: string | null; visibility: "public" | "private"; skills: Skill[]; url: string; poster_url: string; duration_seconds: number | null; content_type: string; size_bytes: number; created_at: string }
export interface Match { label: string | null; score: number; reciprocal: boolean; they_teach_you: string[]; you_teach_them: string[]; reasons: string[] }
export interface PublicProfile {
  id: string; display_name: string; bio: string | null; pronouns: string | null; gender: string | null; sexuality: string | null; age: number | null
  photo_url: string | null; photo_preview_url: string | null; initials: string; verification: Verification
  offers: UserSkill[]; wants: UserSkill[]; exchange_format: string; availability: string[]; learning_arrangements: string | null
  requirements: string | null; interests: string[]; location_label: string | null; distance_label: string | null; distance_km: number | null
  approx_location: { latitude: number; longitude: number; note: string } | null; videos: Video[]; match: Match; has_conversation: boolean; is_demo: boolean
}
export interface DiscoveryPage { items: PublicProfile[]; total: number; page: number; page_size: number; has_more: boolean; viewer_has_location: boolean; radius_km: number }
export interface Preferences { show_gender: boolean; show_sexuality: boolean; show_pronouns: boolean; show_age: boolean; show_in_discovery: boolean; share_approx_location: boolean; email_notifications: boolean }
export interface OwnProfile {
  id: string; email: string; display_name: string; date_of_birth: string; age: number; gender: string | null; sexuality: string | null; pronouns: string | null; bio: string | null
  offers: UserSkill[]; wants: UserSkill[]; exchange_format: string; availability: string[]; learning_arrangements: string | null; requirements: string | null; interests: string[]
  location_label: string | null; latitude: number | null; longitude: number | null; has_location: boolean; discovery_radius_km: number
  photo_url: string | null; photo_preview_url: string | null; videos: Video[]; verification: Verification; onboarding_completed: boolean; completed_steps: string[]
  preferences: Preferences; created_at: string
}
export interface Session { user_id: string; email: string; profile_id: string; display_name: string | null; photo_url: string | null; onboarding_completed: boolean; is_demo: boolean; csrf_token?: string }
export interface Option { value: string; label: string }
export interface AppConfig {
  app_name: string; demo_mode: boolean; donation_url: string | null; verification_provider: string; verification_is_simulated: boolean
  limits: { max_image_mb: number; max_video_mb: number; max_video_seconds: number; video_formats: string[]; max_videos: number; password_min_length: number }
  options: Record<"genders" | "sexualities" | "pronouns" | "availability" | "exchange_formats" | "skill_levels" | "skill_categories" | "report_reasons" | "feedback_categories", Option[]>
}
export interface OnboardingProgress {
  steps: { key: string; title: string; completed: boolean }[]; completed_steps: string[]; current_step: string; completed: boolean
  draft: Record<string, Record<string, any>>
}
export interface Participant { profile_id: string; display_name: string; photo_url: string | null; initials?: string }
export interface ChatMessage { id: number; conversation_id: string; sender_is_me: boolean; body: string; created_at: string }
export interface Conversation { id: string; other: Participant; last_message: ChatMessage | null; unread_count: number; can_send: boolean; blocked_by_me: boolean; blocked_me: boolean; updated_at: string }
export interface MessagesPage { items: ChatMessage[]; has_more_before: boolean; other_last_read_message_id: number }
