import os
import requests


def get_aqi(lat: float, lon: float) -> dict:
    """Fetch AQI using latitude & longitude from WAQI API."""
    from dotenv import load_dotenv
    load_dotenv()

    WAQI_KEY = os.getenv("WAQI_KEY")

    if not WAQI_KEY:
        return {
            "status": "error",
            "error_message": "WAQI API key not configured."
        }

    try:
        url = f"http://api.waqi.info/feed/geo:{lat};{lon}/"
        params = {"token": WAQI_KEY}

        response = requests.get(url, params=params, timeout=5)
        data = response.json()

        if data.get("status") != "ok":
            return {
                "status": "error",
                "error_message": data.get("data", "Unable to fetch AQI.")
            }

        aqi_value = data["data"]["aqi"]

        # Dominant pollutant if available
        dominant = data["data"].get("dominentpol", "PM2.5")

        # Category + health advisory
        if aqi_value <= 50:
            category = "Good"
            advisory = "Air quality is satisfactory. No restrictions."
            emoji = "🟢"
        elif aqi_value <= 100:
            category = "Moderate"
            advisory = "Acceptable air quality. Unusually sensitive people should limit prolonged outdoor exertion."
            emoji = "🟡"
        elif aqi_value <= 150:
            category = "Unhealthy for Sensitive Groups"
            advisory = "Children, elderly, and people with respiratory conditions should limit outdoor activity."
            emoji = "🟠"
        elif aqi_value <= 200:
            category = "Unhealthy"
            advisory = "Everyone may begin to experience health effects. Wear a mask outdoors. Limit prolonged exertion."
            emoji = "🔴"
        elif aqi_value <= 300:
            category = "Very Unhealthy"
            advisory = "Health alert: significant health effects for everyone. Avoid outdoor activity. Wear N95 mask if going out."
            emoji = "🟣"
        else:
            category = "Hazardous"
            advisory = "Emergency conditions. Everyone is affected. Stay indoors with air purifier if possible."
            emoji = "⚫"

        report = (
            f"AQI: {aqi_value} {emoji} — {category}\n"
            f"  Dominant pollutant: {dominant.upper()}\n"
            f"  Health advisory: {advisory}"
        )

        return {
            "status": "success",
            "aqi": aqi_value,
            "category": category,
            "dominant_pollutant": dominant,
            "advisory": advisory,
            "report": report
        }

    except Exception as e:
        return {
            "status": "error",
            "error_message": str(e)
        }