"""ImageKit storage for profile photos."""

import base64
import os

from django.core.files.storage import Storage
from django.utils.deconstruct import deconstructible
from imagekitio import ImageKit
from imagekitio.models.UploadFileRequestOptions import UploadFileRequestOptions


@deconstructible
class ImageKitStorage(Storage):
    def __init__(self):
        self.url_endpoint = os.getenv("IMAGEKIT_URL_ENDPOINT", "").rstrip("/")
        self.imagekit = ImageKit(
            private_key=os.getenv("IMAGEKIT_PRIVATE_KEY", ""),
            public_key=os.getenv("IMAGEKIT_PUBLIC_KEY", ""),
            url_endpoint=self.url_endpoint,
        )

    def _save(self, name, content):
        folder = name.rpartition("/")[0].strip("/")
        encoded = base64.b64encode(content.read()).decode("ascii")
        result = self.imagekit.upload_file(
            file=encoded,
            file_name=name.rpartition("/")[2],
            options=UploadFileRequestOptions(
                folder=f"/{folder}" if folder else "/avatars",
                use_unique_file_name=True,
            ),
        )
        return result.file_path.lstrip("/")

    def url(self, name):
        if not name:
            return ""
        if name.startswith("http"):
            return name
        return f"{self.url_endpoint}/tr:w-400,h-400,fo-face/{name.lstrip('/')}"

    def exists(self, name):
        return False
