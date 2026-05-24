from multi_tool_agent.tools.weather import get_weather
from multi_tool_agent.tools.aqi import get_aqi
from multi_tool_agent.tools.traffic import get_traffic
from multi_tool_agent.tools.news import get_news
from multi_tool_agent.tools.hotels import get_hotels


def collect_city_data(city: str) -> dict:
    weather = get_weather(city)

    if weather["status"] != "success":
        return {"status": "error", "error": weather}

    lat = weather["lat"]
    lon = weather["lon"]

    aqi = get_aqi(lat, lon)
    traffic = get_traffic(lat, lon)
    news = get_news(city)
    hotels = get_hotels(lat, lon)

    return {
        "status": "success",
        "city": city,
        "weather": weather,
        "aqi": aqi,
        "traffic": traffic,
        "news": news,
        "hotels": hotels
    }
