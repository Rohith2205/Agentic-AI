import os
import requests
from dotenv import load_dotenv

load_dotenv()


# ── Amadeus OAuth token ───────────────────────────────────────────────────────

def get_amadeus_token() -> str | None:
    """Fetch a fresh OAuth2 token from Amadeus."""
    AMADEUS_API_KEY    = os.getenv("AMADEUS_API_KEY")
    AMADEUS_API_SECRET = os.getenv("AMADEUS_API_SECRET")

    if not AMADEUS_API_KEY or not AMADEUS_API_SECRET:
        return None

    try:
        url  = "https://test.api.amadeus.com/v1/security/oauth2/token"
        data = {
            "grant_type"   : "client_credentials",
            "client_id"    : AMADEUS_API_KEY,
            "client_secret": AMADEUS_API_SECRET,
        }
        response = requests.post(url, data=data, timeout=5)
        return response.json().get("access_token")
    except Exception:
        return None


# ── Price estimator (Amadeus sandbox returns no live prices) ──────────────────

def _estimate_price(hotel_name: str, budget_per_night: float | None) -> str:
    """
    Amadeus test sandbox does not return real prices.
    We estimate a bracket based on common hotel tier keywords in the name.
    If a budget is supplied, we flag whether it fits.
    """
    name_lower = hotel_name.lower()

    if any(k in name_lower for k in ["taj", "oberoi", "leela", "marriott", "hyatt", "hilton", "ritz", "sheraton", "westin"]):
        low, high = 8000, 20000
        tier = "Luxury"
    elif any(k in name_lower for k in ["radisson", "novotel", "courtyard", "holiday inn", "ramada", "best western"]):
        low, high = 3500, 8000
        tier = "Upper Mid-range"
    elif any(k in name_lower for k in ["ibis", "oyo", "fab", "ginger", "lemon tree", "treebo", "zostel"]):
        low, high = 800, 3500
        tier = "Budget"
    else:
        low, high = 2000, 6000
        tier = "Mid-range"

    price_str = f"₹{low:,} – ₹{high:,}/night ({tier})"

    if budget_per_night:
        if budget_per_night < low:
            price_str += " ⚠️ Above your budget"
        elif budget_per_night >= low:
            price_str += " ✅ Within budget"

    return price_str


def _estimate_rating(hotel_name: str) -> str:
    name_lower = hotel_name.lower()
    if any(k in name_lower for k in ["taj", "oberoi", "leela", "ritz", "four seasons"]):
        return "⭐⭐⭐⭐⭐ (5-star)"
    elif any(k in name_lower for k in ["marriott", "hyatt", "hilton", "sheraton", "westin", "radisson"]):
        return "⭐⭐⭐⭐ (4-star)"
    elif any(k in name_lower for k in ["novotel", "courtyard", "holiday inn", "ibis", "lemon tree"]):
        return "⭐⭐⭐ (3-star)"
    else:
        return "⭐⭐⭐ (3-star estimate)"


def _estimate_amenities(hotel_name: str) -> str:
    name_lower = hotel_name.lower()
    if any(k in name_lower for k in ["taj", "oberoi", "leela", "ritz", "marriott", "hyatt", "hilton"]):
        return "Pool, Spa, Gym, Restaurant, Room Service, Free WiFi, Valet Parking"
    elif any(k in name_lower for k in ["radisson", "novotel", "courtyard", "holiday inn"]):
        return "Gym, Restaurant, Free WiFi, Business Center, Parking"
    elif any(k in name_lower for k in ["ibis", "ginger", "lemon tree", "oyo", "fab", "treebo"]):
        return "Free WiFi, AC, 24hr Front Desk, Basic Breakfast"
    else:
        return "Free WiFi, AC, 24hr Front Desk"


# ── Main hotel tool ───────────────────────────────────────────────────────────

def get_hotels(city: str, budget_per_night: float = None) -> dict:
    """
    Fetch nearby hotels for a city using Amadeus API.
    Enriches results with estimated pricing tier, rating, and amenities
    since the Amadeus test sandbox does not return live pricing data.

    Args:
        city             : City name (used to get coordinates via OpenWeather)
        budget_per_night : Optional nightly budget in INR for filtering
    """
    try:
        # Step 1: Get city coordinates from OpenWeather
        OPENWEATHER_API_KEY = os.getenv("OPENWEATHER_API_KEY")
        weather_response = requests.get(
            "https://api.openweathermap.org/data/2.5/weather",
            params={"q": city, "appid": OPENWEATHER_API_KEY, "units": "metric"},
            timeout=5
        )
        weather_data = weather_response.json()

        if weather_response.status_code != 200:
            return {
                "status": "error",
                "error_message": f"Could not fetch coordinates for {city}."
            }

        lat = weather_data["coord"]["lat"]
        lon = weather_data["coord"]["lon"]

        # Step 2: Get Amadeus token
        token = get_amadeus_token()
        if not token:
            return {
                "status": "error",
                "error_message": "Could not obtain Amadeus API token. Check AMADEUS_API_KEY and AMADEUS_API_SECRET."
            }

        # Step 3: Fetch hotels by geocode
        response = requests.get(
            "https://test.api.amadeus.com/v1/reference-data/locations/hotels/by-geocode",
            headers={"Authorization": f"Bearer {token}"},
            params={
                "latitude"   : lat,
                "longitude"  : lon,
                "radius"     : 10,        # km — increased from 5 for more results
                "radiusUnit" : "KM",
            },
            timeout=8
        )
        data = response.json()

        hotels_raw = data.get("data", [])

        if not hotels_raw:
            return {
                "status"       : "error",
                "error_message": (
                    "No hotels found via Amadeus sandbox for this location. "
                    "This is a sandbox limitation — real results available with production API key. "
                    "Recommend checking MakeMyTrip, Booking.com, OYO, or Goibibo."
                )
            }

        # Step 4: Enrich top 5 results
        hotels = hotels_raw[:5]
        enriched = []

        for hotel in hotels:
            name      = hotel.get("name", "Unknown Hotel").title()
            hotel_id  = hotel.get("hotelId", "N/A")
            distance  = hotel.get("distance", {})
            dist_val  = distance.get("value", "N/A")
            dist_unit = distance.get("unit", "KM").lower()

            enriched.append({
                "name"      : name,
                "hotel_id"  : hotel_id,
                "rating"    : _estimate_rating(name),
                "price"     : _estimate_price(name, budget_per_night),
                "distance"  : f"{dist_val} {dist_unit} from city center",
                "amenities" : _estimate_amenities(name),
            })

        # Step 5: Build report
        lines = [f"Hotels near {city.title()} (within 10 km):"]
        for i, h in enumerate(enriched, 1):
            lines.append(
                f"\n{i}. {h['name']}\n"
                f"   Rating    : {h['rating']}\n"
                f"   Price     : {h['price']}\n"
                f"   Distance  : {h['distance']}\n"
                f"   Amenities : {h['amenities']}"
            )

        # Best pick = first within budget if budget given, else first result
        if budget_per_night:
            best = next(
                (h for h in enriched if "Within budget" in h["price"]),
                enriched[0]
            )
        else:
            best = enriched[0]

        lines.append(f"\n✅ Recommended: {best['name']} — {best['price']}")

        return {
            "status"            : "success",
            "city"              : city,
            "hotels"            : enriched,
            "recommended"       : best["name"],
            "report"            : "\n".join(lines)
        }

    except Exception as e:
        return {
            "status"       : "error",
            "error_message": str(e)
        }