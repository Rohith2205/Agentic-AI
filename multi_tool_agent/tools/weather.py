import os
import requests


def get_weather(city: str) -> dict:
    """Fetch real-time weather and coordinates from OpenWeather API."""
    from dotenv import load_dotenv
    load_dotenv()

    OPENWEATHER_API_KEY = os.getenv("OPENWEATHER_API_KEY")
    if not OPENWEATHER_API_KEY:
        return {
            "status": "error",
            "error_message": "OpenWeather API key not configured."
        }

    try:
        url = "https://api.openweathermap.org/data/2.5/weather"
        params = {
            "q": city,
            "appid": OPENWEATHER_API_KEY,
            "units": "metric"
        }

        response = requests.get(url, params=params, timeout=5)
        data = response.json()

        if response.status_code != 200:
            return {
                "status": "error",
                "error_message": data.get("message", "Unable to fetch weather data.")
            }

        temperature  = data["main"]["temp"]
        feels_like   = data["main"]["feels_like"]
        humidity     = data["main"]["humidity"]
        condition    = data["weather"][0]["description"]
        wind_speed   = data["wind"]["speed"]          # m/s
        wind_kmh     = round(wind_speed * 3.6, 1)     # convert to km/h
        visibility   = data.get("visibility", None)   # metres
        lat          = data["coord"]["lat"]
        lon          = data["coord"]["lon"]

        # Human-readable feel
        if temperature >= 40:
            feel_note = "Extremely hot — stay hydrated and avoid outdoor activity."
        elif temperature >= 35:
            feel_note = "Very hot — limit sun exposure."
        elif temperature >= 28:
            feel_note = "Warm and humid — light clothing recommended."
        elif temperature >= 20:
            feel_note = "Pleasant weather."
        elif temperature >= 10:
            feel_note = "Cool — carry a light jacket."
        else:
            feel_note = "Cold — dress in warm layers."

        vis_text = f"{round(visibility / 1000, 1)} km" if visibility else "N/A"

        report = (
            f"{city.title()} weather: {condition.capitalize()}\n"
            f"  Temperature: {temperature}°C (feels like {feels_like}°C)\n"
            f"  Humidity: {humidity}%\n"
            f"  Wind: {wind_kmh} km/h\n"
            f"  Visibility: {vis_text}\n"
            f"  Advisory: {feel_note}"
        )

        return {
            "status": "success",
            "city": city,
            "temperature": temperature,
            "feels_like": feels_like,
            "humidity": humidity,
            "condition": condition,
            "wind_kmh": wind_kmh,
            "visibility": vis_text,
            "lat": lat,
            "lon": lon,
            "report": report
        }

    except Exception as e:
        return {
            "status": "error",
            "error_message": str(e)
        }