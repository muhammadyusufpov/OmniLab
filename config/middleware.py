"""Deployment-wide response controls."""

from django.conf import settings
from django.http import HttpResponsePermanentRedirect


class DashboardSubdomainMiddleware:
    """Expose the existing dashboard view at the dashboard host root."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        host = request.get_host().split(":", 1)[0].lower()
        if settings.IS_PRODUCTION_ENVIRONMENT:
            if host == "omnilab.ink" and request.path_info == "/dashboard/":
                destination = settings.LOGIN_REDIRECT_URL
                if request.META.get("QUERY_STRING"):
                    destination += "?" + request.META["QUERY_STRING"]
                return HttpResponsePermanentRedirect(destination)
            if host == "dashboard.omnilab.ink":
                if request.path_info == "/dashboard/":
                    destination = settings.LOGIN_REDIRECT_URL
                    if request.META.get("QUERY_STRING"):
                        destination += "?" + request.META["QUERY_STRING"]
                    return HttpResponsePermanentRedirect(destination)
                if request.path_info == "/":
                    request.path_info = "/dashboard/"
        return self.get_response(request)


class SearchIndexControlMiddleware:
    """Keep explicitly marked deployments out of search indexes."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        if settings.OMNILAB_NOINDEX:
            response["X-Robots-Tag"] = "noindex, nofollow"
        return response
