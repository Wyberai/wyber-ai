// The extra component library: small pieces and sections added to the UI kit. Each batch file exports an array of pieces; this file joins them.
import type { Piece, PieceMeta } from './define'
import { PLANNING, COMMERCE } from './appbiz'
import { WEB_NAV, COMPARE, INTEGRATIONS_MORE, TIMELINES, VISIT } from './web3'
import { BLOG, GALLERIES, NEWSLETTER } from './web2'
import { TEAM, LISTINGS, BANNERS } from './web1'
import { ONBOARDING, SETTINGS, MESSAGING } from './appflows'
import { APP_NAV, FEEDBACK } from './appnav'
import { FORMS } from './forms'
import { TABLES } from './tables'
import { DASHBOARD } from './dashboard'
import { CHARTS } from './charts'
import { NUMBERS, LOGOS_TRUST } from './proof'
import { TESTIMONIALS } from './testimonials'
import { PRICING } from './pricing'
import { BADGES, AVATARS, LOADERS, BACKGROUNDS } from './atoms'
import { BUTTONS } from './buttons'

import { SHARED_SOURCE } from './shared'

export * from './define'

// Batches are added here as they are written. Order is the order they show in the gallery.
export const ALL_PIECES: Piece[] = [
  ...BUTTONS,
  ...BADGES,
  ...AVATARS,
  ...LOADERS,
  ...BACKGROUNDS,
  ...PRICING,
  ...TESTIMONIALS,
  ...NUMBERS,
  ...LOGOS_TRUST,
  ...CHARTS,
  ...DASHBOARD,
  ...TABLES,
  ...FORMS,
  ...APP_NAV,
  ...FEEDBACK,
  ...ONBOARDING,
  ...SETTINGS,
  ...MESSAGING,
  ...TEAM,
  ...LISTINGS,
  ...BANNERS,
  ...BLOG,
  ...GALLERIES,
  ...NEWSLETTER,
  ...WEB_NAV,
  ...COMPARE,
  ...INTEGRATIONS_MORE,
  ...TIMELINES,
  ...VISIT,
  ...PLANNING,
  ...COMMERCE,
]

export const MORE_META: PieceMeta[] = ALL_PIECES.map(p => p.meta)

/** Credits by component id, for the server and the screens. */
export const MORE_CREDITS: Record<string, number> = Object.fromEntries(MORE_META.map(m => [m.id, m.credits]))

// Icons are imported under an Ic prefix so they can never clash with names the kit already declares.
const ICONS = 'Check Star ArrowRight ArrowUpRight ArrowDownRight ArrowLeft ChevronRight ChevronLeft ChevronDown ChevronUp Plus Minus X Search Bell Calendar Clock MapPin Phone Mail User Users Settings Home Heart ShoppingBag ShoppingCart CreditCard Package Truck Shield ShieldCheck Lock Zap Globe Layers BarChart3 TrendingUp TrendingDown Download Upload Share2 Filter MoreHorizontal MoreVertical Trash2 Pencil Eye EyeOff Info AlertTriangle CheckCircle2 XCircle Sparkles MessageSquare Send Paperclip Image Play Pause Quote Tag Percent Gift Award Briefcase Building2 Code2 Cpu Database GitBranch Terminal FileText Folder Inbox LayoutGrid List Menu CircleDot Flame Leaf Coffee Utensils Dumbbell Stethoscope GraduationCap Camera Music Wifi Bookmark Link2 Copy RefreshCw LogOut Command Hash AtSign Smile ThumbsUp Receipt Wallet Banknote Landmark Sun Moon Cloud Map Navigation Compass Ticket Headphones Mic Video Film Newspaper Rss'.split(' ')

const HEADER = 'import { ' + ICONS.map(n => n + ' as Ic' + n).join(', ') + " } from 'lucide-react'\n"

export const WYBER_UI_MORE_SOURCE = ALL_PIECES.length ? '\n// ---- more pieces ----\n' + HEADER + SHARED_SOURCE + '\n' + ALL_PIECES.map(p => p.source.trim()).join('\n\n') + '\n' : ''
