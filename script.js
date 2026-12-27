(function() {
  // Utility: Debounce function
  function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
      const later = () => {
        clearTimeout(timeout);
        func(...args);
      };
      clearTimeout(timeout);
      timeout = setTimeout(later, wait);
    };
  }

  // Utility: send a GA4 event. GA4 is loaded only after the visitor consents
  // (see window.glfLoadAnalytics in <head>), so without consent nothing is sent.
  function trackEvent(name, params) {
    if (!window.glfAnalyticsLoaded || window.glfAnalyticsDisabled || typeof window.gtag !== 'function') return;
    window.gtag('event', name, params || {});
  }

  // Main App object
  const App = {
    init() {
      try {
        this.initCookieManager();
        this.initMenu();
        this.initScrollToTop();
        this.initAccordion();
                this.initLeadTracking();
        this.initMapPlaceholder();
      } catch (error) {
        console.error('Error initializing app:', error);
      }
    },

    initCookieManager() {
      CookieManager.init();
    },

    initMenu() {
      const hamburgerMenu = document.getElementById('hamburgerMenu');
      const mainNav = document.getElementById('mainNav');
      if (!hamburgerMenu || !mainNav) return;

      // Velo dietro il menu: dentro l'header, così sta nello stesso contesto di z-index del pannello
      const backdrop = document.createElement('div');
      backdrop.className = 'nav-backdrop';
      mainNav.parentNode.insertBefore(backdrop, mainNav);

      const setOpen = (open) => {
        mainNav.classList.toggle('active', open);
        backdrop.classList.toggle('active', open);
        document.documentElement.classList.toggle('nav-open', open);
        hamburgerMenu.setAttribute('aria-expanded', String(open));
      };
      setOpen(false);

      hamburgerMenu.addEventListener('click', () => {
        setOpen(!mainNav.classList.contains('active'));
      });

      backdrop.addEventListener('click', () => setOpen(false));

      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && mainNav.classList.contains('active')) {
          setOpen(false);
          hamburgerMenu.focus();
        }
      });

      // Se lo schermo si allarga oltre il mobile col menu aperto, non lasciare la pagina bloccata
      window.matchMedia('(min-width: 769px)').addEventListener('change', (e) => {
        if (e.matches) setOpen(false);
      });

      mainNav.querySelectorAll('a').forEach(link => {
        link.addEventListener('click', () => setOpen(false));
      });
    },

    initScrollToTop() {
      let scrollToTopBtn = document.getElementById('scrollToTop');

      // Inject the button if missing on the page (ensures consistency across all pages without duplicating HTML)
      if (!scrollToTopBtn) {
        scrollToTopBtn = document.createElement('button');
        scrollToTopBtn.id = 'scrollToTop';
        scrollToTopBtn.className = 'scroll-to-top';
        const isEn = (document.documentElement.lang || 'it').toLowerCase().startsWith('en');
        scrollToTopBtn.setAttribute('aria-label', isEn ? 'Scroll to top' : 'Torna all\'inizio della pagina');
        scrollToTopBtn.innerHTML = '&#8593;';
        scrollToTopBtn.style.display = 'none';
        document.body.appendChild(scrollToTopBtn);
      }

      const handleScroll = debounce(() => {
        scrollToTopBtn.style.display = window.scrollY > 300 ? 'block' : 'none';
      }, 100);

      window.addEventListener('scroll', handleScroll, { passive: true });

      scrollToTopBtn.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    },

    initAccordion() {
      const accordionHeaders = document.querySelectorAll('.accordion-header');
      if (accordionHeaders.length === 0) return;

      accordionHeaders.forEach(header => {
        header.addEventListener('click', () => {
          const isExpanded = header.getAttribute('aria-expanded') === 'true';
          // Collapse all accordion headers
          accordionHeaders.forEach(h => h.setAttribute('aria-expanded', 'false'));
          if (!isExpanded) {
            header.setAttribute('aria-expanded', 'true');
          }
        });
      });
    },


    // Lead tracking. Without these events GA4 only ever sees pageviews, so the
    // "Generazione di lead" report can show nothing but zeros no matter how many
    // people actually get in touch.
    initLeadTracking() {
      const form = document.querySelector('.contact-form');
      if (form) {
        // Submits blocked by native `required` validation never fire the event at all.
        // Formspree honours the `_next` redirect only on paid plans, so the form is sent in
        // the background and the page moves to our own confirmation page by itself. If that
        // fails for any reason (anti-spam check, network, timeout) the browser sends the form
        // the ordinary way: a possible duplicate is better than a lost message.
        form.addEventListener('submit', async e => {
          if (e.defaultPrevented) return;
          e.preventDefault();
          if (form.dataset.sending) return;
          form.dataset.sending = 'true';
          const button = form.querySelector('[type="submit"]');
          if (button) button.disabled = true;

          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 15000);
          let sent = false;
          try {
            const response = await fetch(form.action, {
              method: 'POST',
              body: new FormData(form),
              headers: { Accept: 'application/json' },
              signal: controller.signal
            });
            sent = response.ok;
          } catch {
            sent = false;
          }
          clearTimeout(timer);

          trackEvent('generate_lead', { method: 'contact_form' });
          if (sent) {
            window.location.assign(form.elements._next.value);
          } else {
            HTMLFormElement.prototype.submit.call(form);
          }
        });

        // Coming back with the browser's Back button must not leave the form locked.
        window.addEventListener('pageshow', () => {
          delete form.dataset.sending;
          const button = form.querySelector('[type="submit"]');
          if (button) button.disabled = false;
        });
      }

      // Email and phone links are the other two ways a visitor becomes a lead.
      // Delegated on document because the href is resolved at click time: Cloudflare
      // rewrites mailto: addresses into /cdn-cgi/l/email-protection placeholders and
      // restores them via its own script, so binding at load time would miss them.
      document.addEventListener('click', e => {
        const link = e.target.closest && e.target.closest('a[href^="mailto:"], a[href^="tel:"]');
        if (!link) return;
        const isEmail = link.getAttribute('href').toLowerCase().startsWith('mailto:');
        trackEvent('contact_click', { method: isEmail ? 'email' : 'phone' });
      });
    },

    // Click-to-load Google Maps: the embed (and its third-party cookies) is only
    // requested after the user explicitly clicks the placeholder.
    initMapPlaceholder() {
      const placeholder = document.querySelector('.map-placeholder[data-map-src]');
      if (!placeholder) return;

      placeholder.addEventListener('click', () => {
        const iframe = document.createElement('iframe');
        iframe.src = placeholder.dataset.mapSrc;
        iframe.width = '600';
        iframe.height = '450';
        iframe.style.border = '0';
        iframe.loading = 'lazy';
        iframe.allowFullscreen = true;
        iframe.referrerPolicy = 'strict-origin-when-cross-origin';
        iframe.title = placeholder.dataset.mapTitle || 'Map';
        placeholder.replaceWith(iframe);
      });
    }
  };

  // Cookie Manager object
  const CookieManager = {
    init() {
      this.cookieBanner = document.getElementById('cookie-banner');
      this.cookiePreferences = document.getElementById('cookie-preferences');
      this.acceptCookiesBtn = document.getElementById('accept-cookies');
      this.rejectCookiesBtn = document.getElementById('reject-cookies');
      this.manageCookiesBtn = document.getElementById('manage-cookies');
      this.savePreferencesBtn = document.getElementById('save-preferences');
      this.cookieSettingsLink = document.getElementById('cookie-settings');
      this.closeBannerBtn = document.getElementById('close-cookie-banner');

      // The X keeps the default settings: technical cookies only (Garante, 10 June 2021).
      if (this.closeBannerBtn) {
        this.closeBannerBtn.addEventListener('click', () => {
          this.rejectNonEssential();
        });
      }

      if (this.acceptCookiesBtn) {
        this.acceptCookiesBtn.addEventListener('click', () => {
          this.acceptAllCookies();
        });
      }

      if (this.rejectCookiesBtn) {
        this.rejectCookiesBtn.addEventListener('click', () => {
          this.rejectNonEssential();
        });
      }

      if (this.manageCookiesBtn) {
        this.manageCookiesBtn.addEventListener('click', () => {
          if (this.cookiePreferences) {
            this.openPreferences();
          } else {
            // Fallback: no preferences panel on this page -> record a "necessary only"
            // choice. Never silently accept analytics without an explicit opt-in.
            this.rejectNonEssential();
          }
        });
      }

      if (this.savePreferencesBtn) {
        this.savePreferencesBtn.addEventListener('click', () => {
          this.savePreferences();
        });
      }

      // Footer "Gestisci cookie" / "Cookie settings" link: reopen the banner so the
      // user can change or withdraw consent at any time (GDPR art. 7(3)).
      if (this.cookieSettingsLink) {
        this.cookieSettingsLink.addEventListener('click', (e) => {
          e.preventDefault();
          this.reopenBanner();
        });
      }

      if (this.hasMadeChoice()) {
        this.hideBanner();
        // Re-assert the stored choice: full measurement only for who opted in.
        this.setAnalyticsConsent(this.analyticsConsentGiven());
      }
    },

    // Persist the consent choice. `analytics` true only on explicit opt-in.
    // We store both a "choice made" flag and the analytics preference so the banner
    // stays hidden on return while the <head> bootstrap can re-read the real consent.
    setConsent(analytics) {
      const secureFlag = location.protocol === 'https:' ? 'Secure; ' : '';
      const maxAge = 60 * 60 * 24 * 365;
      document.cookie = `cookiesAccepted=true; path=/; max-age=${maxAge}; SameSite=Strict; ${secureFlag}`;
      document.cookie = `cookiePreferences=${JSON.stringify({ analytics: !!analytics })}; path=/; max-age=${maxAge}; SameSite=Strict; ${secureFlag}`;
    },

    acceptAllCookies() {
      this.setConsent(true);
      this.hideBanner();
      this.setAnalyticsConsent(true);   // Full measurement only after explicit consent
    },

    rejectNonEssential() {
      this.setConsent(false);       // Necessary only: GA4 is not loaded
      this.setAnalyticsConsent(false);
      this.hideBanner();
    },

    openPreferences() {
      // Show the choice already made, so saving without changes does not revoke it.
      const current = this.analyticsConsentGiven();
      this.cookiePreferences.querySelectorAll("input[name='cookieType']").forEach(cb => {
        if (cb.value === 'analitici' || cb.value === 'analytical') cb.checked = current;
      });
      this.cookiePreferences.style.display = 'block';
      this.cookieBanner.style.display = 'none';

      // Accessibility: move focus into the dialog and allow Escape to close it.
      const focusable = this.cookiePreferences.querySelector('input, button, [tabindex]');
      if (focusable) focusable.focus();
      this._onPrefsKeydown = (e) => {
        if (e.key === 'Escape') this.closePreferences();
      };
      this.cookiePreferences.addEventListener('keydown', this._onPrefsKeydown);
    },

    _teardownPrefsKeydown() {
      if (this._onPrefsKeydown) {
        this.cookiePreferences.removeEventListener('keydown', this._onPrefsKeydown);
        this._onPrefsKeydown = null;
      }
    },

    // Cancel the dialog (e.g. Escape): hide it and bring back the banner so the
    // user can still make a choice. No consent is recorded.
    closePreferences() {
      this.cookiePreferences.style.display = 'none';
      this._teardownPrefsKeydown();
      if (this.cookieBanner) this.cookieBanner.style.display = '';
      if (this.manageCookiesBtn) this.manageCookiesBtn.focus();
    },

    savePreferences() {
      const checkboxes = document.querySelectorAll("#cookie-preferences input[name='cookieType']");
      const analyticalEnabled = Array.from(checkboxes).some(cb =>
        (cb.value === 'analitici' || cb.value === 'analytical') && cb.checked
      );

      this.setConsent(analyticalEnabled);
      this.cookiePreferences.style.display = 'none';
      this._teardownPrefsKeydown();

      // Cookie-based GA4 only if the user explicitly enabled analytical cookies
      this.setAnalyticsConsent(analyticalEnabled);
    },

    // Reopen the banner to let the user change or withdraw consent.
    reopenBanner() {
      if (this.cookiePreferences) {
        this.cookiePreferences.style.display = 'none';
      }
      if (this.cookieBanner) {
        this.cookieBanner.style.display = '';
      }
    },

    hasMadeChoice() {
      return document.cookie.includes('cookiesAccepted=true');
    },

    analyticsConsentGiven() {
      const match = document.cookie.match(/cookiePreferences=([^;]+)/);
      if (!match) return false;
      try {
        const prefs = JSON.parse(decodeURIComponent(match[1]));
        return prefs.analytics === true;
      } catch (e) {
        return false;
      }
    },

    hideBanner() {
      if (this.cookieBanner) {
        this.cookieBanner.style.display = 'none';
      }
      if (this.cookiePreferences) {
        this.cookiePreferences.style.display = 'none';
      }
    },

    // GA4 is loaded only after consent (window.glfLoadAnalytics in <head>).
    // On refusal or withdrawal we stop it on this page and delete its cookies.
    setAnalyticsConsent(granted) {
      if (granted) {
        window.glfAnalyticsDisabled = false;
        window['ga-disable-G-E7P6F0SVRY'] = false;
        if (window.glfAnalyticsLoaded && typeof window.gtag === 'function') {
          window.gtag('consent', 'update', { analytics_storage: 'granted' });
        } else if (typeof window.glfLoadAnalytics === 'function') {
          window.glfLoadAnalytics();
        }
        return;
      }
      // Withdrawal: stop GA4 on this page too, not only from the next one.
      window.glfAnalyticsDisabled = true;
      window['ga-disable-G-E7P6F0SVRY'] = true;
      if (window.glfAnalyticsLoaded && typeof window.gtag === 'function') {
        window.gtag('consent', 'update', { analytics_storage: 'denied' });
      }
      this.deleteAnalyticsCookies();
    },

    // Remove _ga and _ga_<ID> on this host and on the parent domain.
    deleteAnalyticsCookies() {
      const names = document.cookie.split(';')
        .map(c => c.split('=')[0].trim())
        .filter(n => n === '_ga' || n.indexOf('_ga_') === 0);
      const host = location.hostname;
      const domains = ['', host, '.' + host.replace(/^www\./, '')];
      names.forEach(n => {
        domains.forEach(d => {
          document.cookie = `${n}=; path=/; max-age=0${d ? '; domain=' + d : ''}`;
        });
      });
    }
  };

  // Initialize the application once the DOM is loaded
  document.addEventListener('DOMContentLoaded', () => {
    App.init();
  });
})();
