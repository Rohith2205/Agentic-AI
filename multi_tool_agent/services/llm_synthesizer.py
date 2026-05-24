import os
from google import genai
from dotenv import load_dotenv

load_dotenv()

client = genai.Client(api_key=os.getenv("GOOGLE_API_KEY"))


def generate_recommendation(city_data: dict) -> str:
    prompt = f"""
You are UrbanSense AI.

Analyze the following structured city intelligence data and provide a clear travel advisory.

City Data:
{city_data}

Give:
1. Overall safety assessment
2. Environmental concerns
3. Traffic considerations
4. Risk alerts from news
5. Final recommendation

Keep response concise but professional.
"""

    response = client.models.generate_content(
        model="gemini-2.0-flash",
        contents=prompt
    )

    return response.text
