"""Default category elasticity, timezone, and discretionary sub-classification rules."""

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

FlexibilityLevel = Literal["protected", "semi_flexible", "elastic"]

VALID_FLEXIBILITIES: frozenset[str] = frozenset(
	{"protected", "semi_flexible", "elastic"}
)

PROTECTED_PLAID_CODES: frozenset[str] = frozenset(
	{
		"RENT_AND_UTILITIES",
		"LOAN_PAYMENTS",
		"MEDICAL",
		"BANK_FEES",
		"GOVERNMENT_AND_NON_PROFIT",
	}
)

SEMI_FLEXIBLE_PLAID_CODES: frozenset[str] = frozenset(
	{
		"TRANSPORTATION",
		"GENERAL_SERVICES",
		"HOME_IMPROVEMENT",
	}
)

ELASTIC_PLAID_CODES: frozenset[str] = frozenset(
	{
		"FOOD_AND_DRINK",
		"ENTERTAINMENT",
		"GENERAL_MERCHANDISE",
		"TRAVEL",
		"PERSONAL_CARE",
	}
)

NON_BUDGETABLE_PLAID_CODES: frozenset[str] = frozenset(
	{
		"INCOME",
		"TRANSFER_IN",
		"TRANSFER_OUT",
	}
)

# Common fallback offsets when OS tzdata is unavailable (e.g., minimal Windows Python).
_COMMON_TZ_STANDARD_OFFSETS: dict[str, int] = {
	"UTC": 0,
	"America/New_York": -5,
	"US/Eastern": -5,
	"America/Chicago": -6,
	"US/Central": -6,
	"America/Denver": -7,
	"US/Mountain": -7,
	"America/Los_Angeles": -8,
	"US/Pacific": -8,
	"America/Phoenix": -7,
}


def user_local_date(tz_name: str | None = None) -> date:
	"""Resolve today's calendar date in the user's IANA timezone with safe UTC fallback."""
	cleaned = (tz_name or "").strip()
	if not cleaned:
		return datetime.now(timezone.utc).date()
	try:
		return datetime.now(ZoneInfo(cleaned)).date()
	except (ZoneInfoNotFoundError, ValueError, KeyError):
		if cleaned in _COMMON_TZ_STANDARD_OFFSETS:
			tz = timezone(timedelta(hours=_COMMON_TZ_STANDARD_OFFSETS[cleaned]))
			return datetime.now(tz).date()
		return datetime.now(timezone.utc).date()

# Minimum daily buffer preserved per category type when trimming elastic budgets.
MIN_DAILY_BUFFER_BY_PLAID: dict[str, Decimal] = {
	"FOOD_AND_DRINK": Decimal("8.00"),
	"TRANSPORTATION": Decimal("2.00"),
}

# Detailed Plaid codes (or tokens) considered essential vs. cuttable discretionary.
ESSENTIAL_DETAILED_TOKENS: frozenset[str] = frozenset(
	{
		"GROCERIES",
		"PHARMACY",
		"GAS",
		"PUBLIC_TRANSIT",
		"PARKING",
		"TOLLS",
	}
)

DISCRETIONARY_DETAILED_LABELS: dict[str, str] = {
	"FOOD_AND_DRINK_RESTAURANT": "restaurant meals",
	"FOOD_AND_DRINK_FAST_FOOD": "fast food orders",
	"FOOD_AND_DRINK_COFFEE": "coffee shop runs",
	"FOOD_AND_DRINK_BEER_WINE_AND_LIQUOR": "drinks & nightlife",
	"FOOD_AND_DRINK_VENDING_MACHINES": "snacks & vending",
	"FOOD_AND_DRINK_OTHER_FOOD_AND_DRINK": "dining & takeout",
	"ENTERTAINMENT_SPORTING_EVENTS_AMUSEMENT_PARKS_AND_MUSEUMS": "events & outings",
	"ENTERTAINMENT_MUSIC_AND_AUDIO": "entertainment purchases",
	"ENTERTAINMENT_TV_AND_MOVIES": "streaming & movies",
	"ENTERTAINMENT_VIDEO_GAMES": "gaming purchases",
	"GENERAL_MERCHANDISE_CLOTHING_AND_ACCESSORIES": "clothing purchases",
	"GENERAL_MERCHANDISE_ELECTRONICS": "electronics purchases",
	"GENERAL_MERCHANDISE_ONLINE_MARKETPLACES": "online shopping orders",
	"GENERAL_MERCHANDISE_SUPERSTORES": "retail shopping trips",
	"GENERAL_MERCHANDISE_DEPARTMENT_STORES": "department store trips",
	"PERSONAL_CARE_GYMS_AND_FITNESS_CENTERS": "fitness add-ons",
	"PERSONAL_CARE_HAIR_AND_BEAUTY": "salon & beauty visits",
	"TRANSPORTATION_TAXIS_AND_RIDE_SHARES": "rideshare trips",
}


def default_flexibility_for_plaid_code(plaid_code: str | None) -> FlexibilityLevel:
	"""Return the default flexibility tier for a category's Plaid primary code."""
	if plaid_code in PROTECTED_PLAID_CODES or plaid_code in NON_BUDGETABLE_PLAID_CODES:
		return "protected"
	if plaid_code in SEMI_FLEXIBLE_PLAID_CODES:
		return "semi_flexible"
	return "elastic"


def is_essential_detailed_code(detailed_code: str | None) -> bool:
	"""True when a detailed Plaid code represents core staples (e.g. groceries)."""
	if not detailed_code:
		return False
	upper = detailed_code.upper()
	return any(token in upper for token in ESSENTIAL_DETAILED_TOKENS)


def discretionary_label_for_code(
	detailed_code: str | None, category_name: str
) -> str:
	"""Human-friendly plural noun describing cuttable purchases in a category."""
	if detailed_code:
		upper = detailed_code.upper()
		if upper in DISCRETIONARY_DETAILED_LABELS:
			return DISCRETIONARY_DETAILED_LABELS[upper]
		if upper.startswith("FOOD_AND_DRINK_"):
			return "dining out & takeout orders"
		if upper.startswith("GENERAL_MERCHANDISE_"):
			return "discretionary shopping purchases"
		if upper.startswith("ENTERTAINMENT_"):
			return "entertainment purchases"
	if "food" in category_name.lower():
		return "dining out & takeout orders"
	return f"{category_name.lower()} purchases"
