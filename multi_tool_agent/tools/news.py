import os
import requests


def get_news(city: str) -> dict:
    """Fetch recent news headlines related to a city."""
    from dotenv import load_dotenv
    load_dotenv()

    NEWS_API_KEY = os.getenv("NEWS_API_KEY")

    if not NEWS_API_KEY:
        return {
            "status": "error",
            "error_message": "News API key not configured."
        }

    try:
        url = "https://newsapi.org/v2/everything"
        params = {
            "q": city,
            "sortBy": "publishedAt",
            "language": "en",
            "pageSize": 10,          # fetch more, filter below
            "apiKey": NEWS_API_KEY
        }

        response = requests.get(url, params=params, timeout=5)
        data = response.json()

        if response.status_code != 200:
            return {
                "status": "error",
                "error_message": data.get("message", "News API error.")
            }

        articles = data.get("articles", [])

        # Filter out removed articles and very short titles
        articles = [
            a for a in articles
            if a.get("title") and a["title"] != "[Removed]" and len(a["title"]) > 20
        ][:5]

        if not articles:
            return {
                "status": "success",
                "headlines": [],
                "report": f"No significant recent news found for {city}."
            }

        headlines = []
        for i, article in enumerate(articles, 1):
            title = article["title"]
            source = article.get("source", {}).get("name", "Unknown")
            headlines.append(f"{i}. [{source}] {title}")

        report = f"Latest news for {city.title()}:\n" + "\n".join(headlines)

        return {
            "status": "success",
            "headlines": headlines,
            "report": report
        }

    except Exception as e:
        return {
            "status": "error",
            "error_message": str(e)
        }