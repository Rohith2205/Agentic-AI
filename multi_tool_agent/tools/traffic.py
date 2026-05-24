import os
import requests
from dotenv import load_dotenv

load_dotenv()

# ===============================
# Static Traffic Peak Patterns
# ===============================

TRAFFIC_PATTERNS = {
    "hyderabad": {
        "morning_peak": "8:30 AM – 10:30 AM",
        "evening_peak": "5:30 PM – 8:30 PM",
        "zones": ["Hitech City", "Gachibowli", "Madhapur"]
    },
    "bangalore": {
        "morning_peak": "8:00 AM – 10:00 AM",
        "evening_peak": "5:00 PM – 9:00 PM",
        "zones": ["Silk Board", "Whitefield", "Electronic City"]
    },
    "mumbai": {
        "morning_peak": "8:00 AM – 10:30 AM",
        "evening_peak": "5:30 PM – 9:00 PM",
        "zones": ["Andheri", "Bandra", "Lower Parel"]
    },
    "delhi": {
        "morning_peak": "8:00 AM – 10:30 AM",
        "evening_peak": "5:30 PM – 9:00 PM",
        "zones": ["Connaught Place", "Noida Border", "Gurugram"]
    },
    "chennai": {
        "morning_peak": "8:30 AM – 10:30 AM",
        "evening_peak": "5:30 PM – 8:30 PM",
        "zones": ["OMR", "Anna Salai", "Koyambedu"]
    },
    "pune": {
        "morning_peak": "8:30 AM – 10:30 AM",
        "evening_peak": "5:30 PM – 8:30 PM",
        "zones": ["Hinjewadi", "Kothrud", "Shivajinagar"]
    },
}


def get_traffic_pattern(city: str) -> dict:
    """Return peak traffic times and congestion zones for a city."""
    city_key = city.lower().strip()

    pattern = TRAFFIC_PATTERNS.get(city_key, {
        "morning_peak": "8:00 AM – 10:00 AM",
        "evening_peak": "5:00 PM – 8:00 PM",
        "zones": ["City center", "Business districts", "Railway/bus terminals"]
    })

    status = "success" if city_key in TRAFFIC_PATTERNS else "fallback"

    return {
        "status": status,
        "city": city,
        "morning_peak": pattern["morning_peak"],
        "evening_peak": pattern["evening_peak"],
        "congestion_zones": pattern["zones"],
        "report": (
            f"Peak traffic in {city.title()}:\n"
            f"  Morning rush: {pattern['morning_peak']}\n"
            f"  Evening rush: {pattern['evening_peak']}\n"
            f"  Heaviest congestion zones: {', '.join(pattern['zones'])}"
        )
    }


# ===============================
# Real-Time Traffic (TomTom)
# ===============================

def _congestion_label(pct: float) -> str:
    """Convert congestion percentage to a human-readable level."""
    if pct <= 0:
        return "Free flow — roads are clear"
    elif pct < 15:
        return "Light congestion — minor slowdowns"
    elif pct < 35:
        return "Moderate congestion — expect delays"
    elif pct < 60:
        return "Heavy congestion — significant delays"
    else:
        return "Severe congestion — consider alternate routes"


def get_traffic(lat: float, lon: float) -> dict:
    """
    Fetch real-time traffic data from TomTom Flow API.
    Returns speed comparison, congestion %, and a human-readable report.
    """
    TOMTOM_API_KEY = os.getenv("TOMTOM_API_KEY")

    if not TOMTOM_API_KEY:
        return {
            "status": "error",
            "error_message": "TomTom API key not configured."
        }

    try:
        url = "https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json"
        params = {
            "key": TOMTOM_API_KEY,
            "point": f"{lat},{lon}"
        }

        response = requests.get(url, params=params, timeout=5)
        data = response.json()

        if response.status_code != 200:
            return {
                "status": "error",
                "error_message": data.get("message", "TomTom API error.")
            }

        segment = data.get("flowSegmentData", {})
        free_flow_speed = segment.get("freeFlowSpeed", 0)
        current_speed   = segment.get("currentSpeed", 0)
        current_travel_time = segment.get("currentTravelTime", 0)
        free_flow_travel_time = segment.get("freeFlowTravelTime", 0)

        # Congestion: how much slower than free flow (clamped to 0–100)
        if free_flow_speed > 0:
            congestion_pct = max(0, round((1 - current_speed / free_flow_speed) * 100, 1))
        else:
            congestion_pct = 0

        # Delay in minutes
        delay_seconds = max(0, current_travel_time - free_flow_travel_time)
        delay_minutes = round(delay_seconds / 60, 1)

        label = _congestion_label(congestion_pct)

        report = (
            f"Current speed: {current_speed} km/h "
            f"(normal free-flow speed: {free_flow_speed} km/h)\n"
            f"Congestion level: {congestion_pct}% — {label}\n"
            f"Estimated delay: {delay_minutes} min compared to free-flow conditions"
        )

        return {
            "status": "success",
            "current_speed_kmh": current_speed,
            "free_flow_speed_kmh": free_flow_speed,
            "congestion_percentage": congestion_pct,
            "congestion_label": label,
            "delay_minutes": delay_minutes,
            "report": report
        }

    except Exception as e:
        return {
            "status": "error",
            "error_message": str(e)
        }