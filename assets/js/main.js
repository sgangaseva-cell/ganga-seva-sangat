(function(){
  "use strict";
  document.documentElement.classList.add('js');

  // ---- Footer year ----
  var yearEl = document.getElementById('year');
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  // ---- Mobile menu ----
  var hamburger = document.getElementById('hamburger');
  var menuClose = document.getElementById('menuClose');
  var menu = document.getElementById('menu');
  var overlay = document.getElementById('navOverlay');
  var lastFocus;
  var menuCloseTimer = null;

  function openMenu(){
    if (!menu || !overlay || !hamburger) return;
    if (menuCloseTimer) { clearTimeout(menuCloseTimer); menuCloseTimer = null; }
    overlay.hidden = false;
    lastFocus = document.activeElement;
    menu.classList.add('open');
    overlay.hidden = false;
    requestAnimationFrame(function(){ overlay.classList.add('show'); });
    hamburger.classList.add('open');
    hamburger.setAttribute('aria-expanded','true');
    document.body.style.overflow = 'hidden';
    var firstLink = menu.querySelector('a');
    if (firstLink) firstLink.focus({ preventScroll: true });
  }
  function closeMenu(){
    if (!menu || !overlay || !hamburger) return;
    menu.classList.remove('open');
    overlay.classList.remove('show');
    if (menuCloseTimer) clearTimeout(menuCloseTimer);
    menuCloseTimer = setTimeout(function(){
      if (!menu.classList.contains('open')) overlay.hidden = true;
      menuCloseTimer = null;
    }, 350);
    hamburger.classList.remove('open');
    hamburger.setAttribute('aria-expanded','false');
    document.body.style.overflow = '';
    if (lastFocus) lastFocus.focus({ preventScroll: true });
  }
  if (menuClose) menuClose.addEventListener('click', closeMenu);
  if (hamburger && menu && overlay) {
    hamburger.addEventListener('click', function(){
      menu.classList.contains('open') ? closeMenu() : openMenu();
    });
    overlay.addEventListener('click', closeMenu);
    document.addEventListener('keydown', function(e){
      if (e.key === 'Escape' && menu.classList.contains('open')) closeMenu();
    });
    menu.querySelectorAll('a').forEach(function(a){
      a.addEventListener('click', function(){
        if (window.innerWidth <= 980) closeMenu();
      });
    });
  }

  // ---- Compact social/connect dropdown for mobile header ----
  var connectWrap = document.getElementById('connectWrap');
  var connectTrigger = document.getElementById('connectTrigger');
  var connectDropdown = document.getElementById('connectDropdown');

  if (connectWrap && connectTrigger && connectDropdown) {
    function closeConnectDropdown(returnFocus) {
      connectDropdown.hidden = true;
      connectTrigger.setAttribute('aria-expanded', 'false');
      if (returnFocus) connectTrigger.focus();
    }

    connectTrigger.addEventListener('click', function () {
      var isOpen = connectDropdown.hidden;
      connectDropdown.hidden = !isOpen;
      connectTrigger.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });

    connectDropdown.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', function () {
        closeConnectDropdown(false);
      });
    });

    document.addEventListener('click', function (event) {
      if (!connectWrap.contains(event.target)) closeConnectDropdown(false);
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !connectDropdown.hidden) {
        closeConnectDropdown(true);
      }
    });
  }

  // ---- Volunteer directory: live search and profession filter ----
  var volunteerSearch = document.getElementById('gssVolSearch');
  var volunteerProfession = document.getElementById('gssVolProfession');
  var volunteerGrid = document.getElementById('gssVolGrid');
  var volunteerCount = document.getElementById('gssVolCount');
  var volunteerEmpty = document.getElementById('gssVolEmpty');

  if (volunteerSearch && volunteerProfession && volunteerGrid) {
    var volunteerCards = Array.prototype.slice.call(volunteerGrid.querySelectorAll('.volunteer-card'));
    var volunteerProfessions = Array.from(new Set(volunteerCards.map(function(card) {
      return (card.dataset.profession || '').trim();
    }).filter(Boolean))).sort(function(a, b) {
      return a.localeCompare(b, 'hi-IN');
    });

    volunteerProfessions.forEach(function(profession) {
      var option = document.createElement('option');
      option.value = profession;
      option.textContent = profession;
      volunteerProfession.appendChild(option);
    });

    function normalizeVolunteerText(value) {
      return String(value || '').trim().toLocaleLowerCase('hi-IN');
    }

    function filterVolunteerDirectory() {
      var query = normalizeVolunteerText(volunteerSearch.value);
      var selectedProfession = volunteerProfession.value;
      var visibleCount = 0;

      volunteerCards.forEach(function(card) {
        var name = normalizeVolunteerText(card.dataset.name);
        var role = normalizeVolunteerText(card.dataset.role);
        var profession = normalizeVolunteerText(card.dataset.profession);
        var searchable = normalizeVolunteerText(card.textContent);
        var queryMatch = !query || [name, role, profession, searchable].some(function(value) {
          return value.indexOf(query) !== -1;
        });
        var professionMatch = !selectedProfession || card.dataset.profession === selectedProfession;
        var visible = queryMatch && professionMatch;
        card.hidden = !visible;
        if (visible) visibleCount++;
      });

      if (volunteerCount) volunteerCount.textContent = visibleCount + ' साथी';
      if (volunteerEmpty) volunteerEmpty.hidden = visibleCount !== 0;
    }

    volunteerSearch.addEventListener('input', filterVolunteerDirectory);
    volunteerProfession.addEventListener('change', filterVolunteerDirectory);
    filterVolunteerDirectory();
  }

  // ---- Accessible language dropdown (external Google Translate, no embedded tracker) ----
  var languageDropdown = document.getElementById('languageDropdown');
  var languageTrigger = document.getElementById('languageTrigger');
  var languageMenu = document.getElementById('languageMenu');

  if (languageDropdown && languageTrigger && languageMenu) {
    function closeLanguageMenu(returnFocus) {
      languageDropdown.classList.remove('open');
      languageTrigger.setAttribute('aria-expanded', 'false');
      if (returnFocus) languageTrigger.focus();
    }

    languageTrigger.addEventListener('click', function () {
      var isOpen = languageDropdown.classList.toggle('open');
      languageTrigger.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });

    languageMenu.querySelectorAll('.language-option').forEach(function (option) {
      option.addEventListener('click', function () {
        var selectedLang = option.getAttribute('data-google-lang');
        var localChoice = option.getAttribute('data-lang-choice');

        if (localChoice === 'hi' || !selectedLang) {
          closeLanguageMenu(false);
          if (window.innerWidth <= 980 && menu && menu.classList.contains('open')) closeMenu();
          return;
        }

        var translateUrl;
        if (selectedLang === 'auto') {
          translateUrl = 'https://translate.google.com/?sl=hi&tl=en&op=translate';
        } else {
          translateUrl = 'https://translate.google.com/translate?sl=hi&tl=' +
            encodeURIComponent(selectedLang) + '&u=' + encodeURIComponent(window.location.href);
        }
        window.open(translateUrl, '_blank', 'noopener,noreferrer');
        closeLanguageMenu(false);
        if (window.innerWidth <= 980 && menu && menu.classList.contains('open')) closeMenu();
      });
    });

    document.addEventListener('click', function (event) {
      if (!languageDropdown.contains(event.target)) closeLanguageMenu(false);
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && languageDropdown.classList.contains('open')) {
        closeLanguageMenu(true);
      }
    });
  }

  // ---- Reveal-on-scroll: observer plus scroll fallback for large sections ----
  var revealEls = Array.prototype.slice.call(document.querySelectorAll('.reveal'));

  function revealVisibleElements() {
    var viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    revealEls.forEach(function(el) {
      if (el.classList.contains('in')) return;
      var style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return;
      var rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 && rect.bottom > -24 && rect.top < viewportHeight + 24) {
        el.classList.add('in');
      }
    });
  }

  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function(entries) {
      entries.forEach(function(entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.01, rootMargin: '0px 0px -4% 0px' });
    revealEls.forEach(function(el) { io.observe(el); });
  } else {
    revealEls.forEach(function(el) { el.classList.add('in'); });
  }

  var revealScheduled = false;
  function onRevealScroll() {
    if (revealScheduled) return;
    revealScheduled = true;
    requestAnimationFrame(function() {
      revealScheduled = false;
      revealVisibleElements();
    });
  }
  window.addEventListener('scroll', onRevealScroll, { passive: true });
  window.addEventListener('resize', onRevealScroll);
  revealVisibleElements();

  // ---- Contact form — honest, no fake backend ----
  var form = document.getElementById('contactForm');
  if (form) {
    form.addEventListener('submit', function(e){
      e.preventDefault();
      var nameInput = document.getElementById('name');
      var phoneInput = document.getElementById('phone');
      var errName = document.getElementById('err-name');
      var errPhone = document.getElementById('err-phone');
      var note = form.querySelector('.notice-demo');

      var nameOk = nameInput && nameInput.value.trim().length > 0;
      var digits = (phoneInput ? phoneInput.value : '').replace(/\D/g,'');
      var phoneOk = /^[6-9]\d{9}$/.test(digits.slice(-10));

      if (errName) errName.textContent = nameOk ? '' : 'कृपया अपना नाम भरें।';
      if (errPhone) errPhone.textContent = phoneOk ? '' : 'कृपया सही 10 अंकों का मोबाइल नंबर भरें।';
      if (!nameOk || !phoneOk) return;

      if (note) {
        note.innerHTML = '<strong>सूचना:</strong> यह फॉर्म अभी सक्रिय नहीं है। कृपया फोन, WhatsApp या ईमेल से सीधे संपर्क करें — ' +
          '<a href="tel:+918528722524">+91 85287 22524</a> · ' +
          '<a href="mailto:sgangaseva@gmail.com">sgangaseva@gmail.com</a>';
        note.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  }

  // ==================================================================
  // ---- SEVA GALLERY: real-photo albums + shared lightbox ----
  // ==================================================================
  var ALBUMS = {
    annadan: {
      title: 'अन्नदान / प्रसाद सेवा',
      photos: [
        { src: './assets/img/annadan.jpg', alt: 'अन्नदान सेवा — मीर घाट वाराणसी, भक्तों में प्रसाद वितरण', cap: 'अन्नदान सेवा — मीर घाट' },
        { src: './assets/img/gallery/annadan-01.jpg', alt: 'भंडारा सेवा — भात एवं दाल वितरण की तैयारी', cap: 'भंडारा सेवा — भात एवं दाल वितरण की तैयारी' },
        { src: './assets/img/gallery/annadan-02.jpg', alt: 'भंडारा सेवा — सब्ज़ी तैयार करना', cap: 'भंडारा सेवा — सब्ज़ी तैयार करना' },
        { src: './assets/img/gallery/annadan-03.jpg', alt: 'भंडारा सेवा — सब्ज़ी काटने की तैयारी', cap: 'भंडारा सेवा — सब्ज़ी काटने की तैयारी' },
        { src: './assets/img/gallery/annadan-04.jpg', alt: 'भंडारा सेवा — बड़ी देग खोलते हुए', cap: 'भंडारा सेवा — बड़ी देग खोलते हुए' },
        { src: './assets/img/gallery/annadan-05.jpg', alt: 'भंडारा सेवा — पूड़ी हेतु आटा गूंधना', cap: 'भंडारा सेवा — पूड़ी हेतु आटा गूंधना' },
        { src: './assets/img/gallery/annadan-06.jpg', alt: 'भंडारा सेवा — ग्रेवी तैयार करना', cap: 'भंडारा सेवा — ग्रेवी तैयार करना' },
        { src: './assets/img/gallery/annadan-07.jpg', alt: 'भंडारा सेवा — पूड़ी-सब्ज़ी प्रसाद वितरण', cap: 'भंडारा सेवा — पूड़ी-सब्ज़ी प्रसाद वितरण' }
      ]
    },
    'ganga-ghat': {
      title: 'पितृ सेवा',
      photos: [
        { src: './assets/img/gallery/ganga-ghat-01.jpg', alt: 'गंगा घाट सेवा — पूजन एवं अनुष्ठान', cap: 'गंगा घाट सेवा — पूजन एवं अनुष्ठान' },
        { src: './assets/img/gallery/ganga-ghat-02.jpg', alt: 'गंगा घाट सेवा — जलाभिषेक', cap: 'गंगा घाट सेवा — जलाभिषेक' }
      ]
    },
    jal: {
      title: 'जल सेवा',
      photos: [
        { src: './assets/img/gallery/jal-01.jpg', alt: 'जल सेवा — घाट पर जल व्यवस्था', cap: 'जल सेवा — घाट पर जल व्यवस्था' },
        { src: './assets/img/gallery/jal-02.jpg', alt: 'जल सेवा — शरबत/जल वितरण की तैयारी', cap: 'जल सेवा — शरबत/जल वितरण की तैयारी (रात्रि सेवा)' },
        { src: './assets/img/gallery/jal-03.jpg', alt: 'जल सेवा — शरबत वितरण हेतु तैयार गिलास', cap: 'जल सेवा — शरबत वितरण हेतु तैयार गिलास' },
        { src: './assets/img/gallery/jal-04.jpg', alt: 'जल सेवा — जल पात्र की व्यवस्था', cap: 'जल सेवा — जल पात्र की व्यवस्था' },
        { src: './assets/img/gallery/jal-05.jpg', alt: 'जल सेवा — शरबत घोल तैयार करना', cap: 'जल सेवा — शरबत घोल तैयार करना' },
        { src: './assets/img/gallery/jal-06.jpg', alt: 'जल सेवा — सामग्री की व्यवस्था', cap: 'जल सेवा — सामग्री की व्यवस्था (शरबत हेतु)' }
      ]
    },
    pitra: {
      title: 'घाट सेवा',
      photos: [
        { src: './assets/img/jal-tarpan.jpg', alt: 'जल एवं तर्पण सेवा — गंगा तट वाराणसी', cap: 'जल एवं तर्पण सेवा — गंगा तट' }
      ]
    },
    community: {
      title: 'सामुदायिक सेवा',
      photos: [
        { src: './assets/img/gallery/community-01.jpg', alt: 'सामुदायिक सेवा — घाट पर स्वयंसेवक एवं सेवा दल', cap: 'सामुदायिक सेवा — घाट पर स्वयंसेवक एवं सेवा दल' }
      ]
    }
  };

  var albumOverlay = document.getElementById('albumOverlay');
  var albumPanelTitle = document.getElementById('albumPanelTitle');
  var albumPanelGrid = document.getElementById('albumPanelGrid');
  var albumClose = document.getElementById('albumClose');
  var albumTrigger = null;

  function openAlbum(key, triggerEl) {
    var album = ALBUMS[key];
    if (!album || !albumOverlay || !albumPanelGrid) return;
    albumTrigger = triggerEl || null;
    albumPanelTitle.textContent = album.title + ' — ' + album.photos.length + ' तस्वीरें';
    albumPanelGrid.innerHTML = '';
    album.photos.forEach(function (photo, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', photo.cap);
      var img = document.createElement('img');
      img.src = photo.src;
      img.alt = photo.alt;
      img.loading = 'lazy';
      b.appendChild(img);
      b.addEventListener('click', function () { openLightbox(album.photos, i, b); });
      albumPanelGrid.appendChild(b);
    });
    albumOverlay.hidden = false;
    document.body.style.overflow = 'hidden';
    if (albumClose) albumClose.focus();
  }
  function closeAlbum() {
    if (!albumOverlay) return;
    albumOverlay.hidden = true;
    if (!lightbox || lightbox.hidden) document.body.style.overflow = '';
    if (albumTrigger) albumTrigger.focus();
  }
  document.querySelectorAll('.album-card').forEach(function (btn) {
    btn.addEventListener('click', function () { openAlbum(btn.getAttribute('data-album'), btn); });
  });
  if (albumClose) albumClose.addEventListener('click', closeAlbum);
  if (albumOverlay) {
    albumOverlay.addEventListener('click', function (e) { if (e.target === albumOverlay) closeAlbum(); });
  }

  // ---- Lightbox (shared by albums + poster grid) ----
  var lightbox = document.getElementById('lightbox');
  var lbImage = document.getElementById('lbImage');
  var lbCaption = document.getElementById('lbCaption');
  var lbCounter = document.getElementById('lbCounter');
  var lbClose = document.getElementById('lbClose');
  var lbPrev = document.getElementById('lbPrev');
  var lbNext = document.getElementById('lbNext');
  var lbStage = lightbox ? lightbox.querySelector('.lb-stage') : null;
  var currentGallery = [];
  var currentIndex = 0;
  var lightboxTrigger = null;

  function renderLightbox() {
    var photo = currentGallery[currentIndex];
    if (!photo || !lbImage) return;
    lbImage.src = photo.src;
    lbImage.alt = photo.alt || '';
    if (lbCaption) lbCaption.textContent = photo.cap || '';
    if (lbCounter) lbCounter.textContent = (currentIndex + 1) + ' / ' + currentGallery.length;
    var multi = currentGallery.length > 1;
    if (lbPrev) lbPrev.style.display = multi ? '' : 'none';
    if (lbNext) lbNext.style.display = multi ? '' : 'none';
  }
  function openLightbox(gallery, index, triggerEl) {
    if (!lightbox || !gallery || !gallery.length) return;
    currentGallery = gallery;
    currentIndex = index || 0;
    lightboxTrigger = triggerEl || null;
    renderLightbox();
    lightbox.hidden = false;
    document.body.style.overflow = 'hidden';
    if (lbClose) lbClose.focus();
  }
  function closeLightbox() {
    if (!lightbox) return;
    lightbox.hidden = true;
    if (!albumOverlay || albumOverlay.hidden) document.body.style.overflow = '';
    if (lightboxTrigger) lightboxTrigger.focus();
  }
  function lbNextImg() { currentIndex = (currentIndex + 1) % currentGallery.length; renderLightbox(); }
  function lbPrevImg() { currentIndex = (currentIndex - 1 + currentGallery.length) % currentGallery.length; renderLightbox(); }

  if (lbClose) lbClose.addEventListener('click', closeLightbox);
  if (lbNext) lbNext.addEventListener('click', lbNextImg);
  if (lbPrev) lbPrev.addEventListener('click', lbPrevImg);
  if (lightbox) {
    lightbox.addEventListener('click', function (e) { if (e.target === lightbox) closeLightbox(); });
  }
  document.addEventListener('keydown', function (e) {
    if (lightbox && !lightbox.hidden) {
      if (e.key === 'Escape') closeLightbox();
      else if (e.key === 'ArrowRight') lbNextImg();
      else if (e.key === 'ArrowLeft') lbPrevImg();
    } else if (albumOverlay && !albumOverlay.hidden && e.key === 'Escape') {
      closeAlbum();
    }
  });

  // Poster grid — wire each figure to the shared lightbox
  var posterGrid = document.getElementById('posterGrid');
  if (posterGrid) {
    var posterItems = Array.prototype.slice.call(posterGrid.querySelectorAll('.gal-item'));
    var posterPhotos = posterItems.map(function (fig) {
      var img = fig.querySelector('img');
      return {
        src: fig.getAttribute('data-lb-src') || (img ? img.src : ''),
        alt: img ? img.alt : '',
        cap: fig.getAttribute('data-lb-cap') || ''
      };
    });
    posterItems.forEach(function (fig, i) {
      fig.setAttribute('tabindex', '0');
      fig.setAttribute('role', 'button');
      fig.addEventListener('click', function () { openLightbox(posterPhotos, i, fig); });
      fig.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLightbox(posterPhotos, i, fig); }
      });
    });
  }

  // ==================================================================
  // ---- COLLABORATION NETWORK: reuses the shared lightbox above ----
  // ==================================================================
  var COLLAB_GALLERIES = {
    'taste-of-kashi': [
      { src: './assets/img/collaboration/taste-of-kashi.jpg', alt: 'The Taste of Kashi — Bhandhara Food Rate List', cap: 'Taste of Kashi — भंडारा दर सूची' },
      { src: './assets/img/collaboration/bhandara-action.jpg', alt: 'Ghat-side bhandara seva in progress', cap: 'घाट पर भंडारा सेवा — वास्तविक क्षण' }
    ],
    'laxmi-bhawan': [
      { src: './assets/img/collaboration/laxmi-bhawan-pool.jpg', alt: 'Laxmi Bhawan Resort, Vindhyachal', cap: 'Laxmi Bhawan — विंध्याचल' },
      { src: './assets/img/collaboration/ghat-family-namaste.jpg', alt: 'Ghat par sangat ka anubhav', cap: 'घाट पर सेवा का अनुभव — Laxmi Bhawan परिवार' }
    ]
  };
  document.querySelectorAll('[data-collab-gallery]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var gallery = COLLAB_GALLERIES[btn.getAttribute('data-collab-gallery')];
      if (gallery) openLightbox(gallery, 0, btn);
    });
  });

  // Touch swipe (mobile) — next/prev within lightbox
  if (lbStage) {
    var touchStartX = 0, touchEndX = 0;
    lbStage.addEventListener('touchstart', function (e) { touchStartX = e.changedTouches[0].screenX; }, { passive: true });
    lbStage.addEventListener('touchend', function (e) {
      touchEndX = e.changedTouches[0].screenX;
      var delta = touchEndX - touchStartX;
      if (Math.abs(delta) > 40 && currentGallery.length > 1) {
        if (delta < 0) lbNextImg(); else lbPrevImg();
      }
    }, { passive: true });
  }
})();


/* HERO VIDEO — mobile-aware playback and reduced-motion support */
(function () {
  var video = document.getElementById('gss-hero-video');
  if (!video) return;
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduceMotion) {
    video.pause();
    video.removeAttribute('autoplay');
    video.preload = 'none';
    return;
  }
  video.preload = 'metadata';

  // Read the active hero video from a small manifest. To change the video later,
  // replace the file at the stable path or update hero-video.json; no JS edit needed.
  fetch('./assets/video/hero-video.json?v=' + Date.now(), { cache: 'no-store' })
    .then(function (response) {
      if (!response.ok) throw new Error('Hero video settings unavailable');
      return response.json();
    })
    .then(function (settings) {
      if (!settings || typeof settings.src !== 'string' || !settings.src.trim()) return;
      video.src = settings.src;
      if (settings.poster) video.poster = settings.poster;
      video.load();
      if (typeof observer !== 'undefined') {
        observer.unobserve(video);
        observer.observe(video);
      } else {
        playWhenVisible();
      }
    })
    .catch(function () {
      // Keep the existing HTML source as a safe fallback.
    });

  function playWhenVisible() {
    if (document.visibilityState === 'visible') {
      var p = video.play();
      if (p && typeof p.catch === 'function') p.catch(function () {});
    } else {
      video.pause();
    }
  }
  if ('IntersectionObserver' in window) {
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.25) playWhenVisible();
        else video.pause();
      });
    }, { threshold: [0, 0.25, 0.6] });
    observer.observe(video);
  } else {
    playWhenVisible();
  }
  document.addEventListener('visibilitychange', playWhenVisible);
})();
