const footer = document.querySelector('.storefront-footer');

async function loadFooterSettings() {
    const response = await fetch('/api/settings/public');
    if (!response.ok) return;
    const { settings } = await response.json();
    if (!settings) return;
    if (settings.brandName) footer.querySelector('[data-brand-name]').textContent = settings.brandName;
    if (settings.contactPhone) {
        footer.querySelector('[data-contact-phone]').textContent = settings.contactPhone;
        let digits = settings.contactPhone.replace(/\D/g, '');
        if (digits.length === 10) digits = '91' + digits;
        if (digits) footer.querySelectorAll('[data-whatsapp-link]').forEach(link => link.href = 'https://wa.me/' + digits);
    }
    if (settings.instagramHandle) {
        const handle = settings.instagramHandle.trim();
        const url = /^https?:\/\//i.test(handle) ? handle : 'https://www.instagram.com/' + encodeURIComponent(handle.replace(/^@/, '')) + '/';
        footer.querySelectorAll('[data-instagram-link]').forEach(link => link.href = url);
    }
    if (settings.deliveryPickupCopy) footer.querySelector('#footerLocationText').textContent =
        settings.deliveryPickupCopy.replace(/your local area|your city/gi, settings.city || 'your area');
}

loadFooterSettings().catch(() => { /* The footer includes usable default contact details. */ });
