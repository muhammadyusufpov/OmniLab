from allauth.account.adapter import DefaultAccountAdapter
from allauth.core.exceptions import ImmediateHttpResponse
from allauth.socialaccount.adapter import DefaultSocialAccountAdapter
from django.conf import settings
from django.contrib.auth import get_user_model
from django.shortcuts import redirect


class OmniLabAccountAdapter(DefaultAccountAdapter):
    def is_open_for_signup(self, request):
        # Password signup uses OmniLab's own compact form.
        return False


class OmniLabSocialAccountAdapter(DefaultSocialAccountAdapter):
    def is_open_for_signup(self, request, sociallogin):
        return settings.OMNILAB_ACCOUNTS_ENABLED

    def pre_social_login(self, request, sociallogin):
        if not settings.OMNILAB_ACCOUNTS_ENABLED:
            raise ImmediateHttpResponse(redirect('sign_in'))
        if sociallogin.is_existing:
            return
        verified = [address.email.strip().lower() for address in sociallogin.email_addresses
                    if address.verified and address.email]
        if not verified:
            raise ImmediateHttpResponse(redirect('sign_in'))
        email = verified[0]
        # Existing password accounts need their own proof of control before linking.
        if get_user_model().objects.filter(email__iexact=email).exists():
            raise ImmediateHttpResponse(redirect('sign_in'))
        sociallogin.user.email = email
        sociallogin.user.username = email
        name = (getattr(getattr(sociallogin, 'account', None), 'extra_data', None) or {}).get('name')
        if not name:
            name = ' '.join(filter(None, (getattr(sociallogin.user, 'first_name', ''), getattr(sociallogin.user, 'last_name', ''))))
        if isinstance(name, str) and name.strip():
            sociallogin.user.first_name, _, sociallogin.user.last_name = ' '.join(name.split()).partition(' ')
