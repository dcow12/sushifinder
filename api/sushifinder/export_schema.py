"""Print the OpenAPI document, used to generate src/lib/api-schema.ts."""

import json

from .main import create_app

if __name__ == "__main__":
    print(json.dumps(create_app().openapi(), indent=2))
