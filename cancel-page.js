// Public cancellation page (§312k BGB): cancel.html / cancel-de.html / cancel-tr.html.
// No login. Step 1 form → step 2 confirm ("Jetzt kündigen") → step 3 the full declaration
// (date and time, reference) with save / print, plus a confirmation email. The member is
// matched on the server; the page shows the same answer whether or not an account exists.
(function () {
  const lang = document.documentElement.lang === 'de' ? 'de' : document.documentElement.lang === 'tr' ? 'tr' : 'en';
  const T = {
    de: { h1: 'Mitgliedschaft hier kündigen', intro: 'Kündige deine Mitgliedschaft ohne Login.', name: 'Name', email: 'E-Mail-Adresse deines Kontos', contract: 'Vertrag',
          contractVal: 'Live Classes (Mitgliedschaft)', kind: 'Art der Kündigung', ord: 'Ordentliche Kündigung', ordSub: 'zum Ende des bezahlten Zeitraums',
          extra: 'Außerordentliche Kündigung', extraSub: 'aus wichtigem Grund, mit Begründung', reason: 'Kündigungsgrund', reasonPh: 'Bitte beschreibe den wichtigen Grund',
          next: 'Weiter', confirmH: 'Bitte bestätige deine Kündigung.', confirmBtn: 'Jetzt kündigen', back: 'Angaben ändern', confirmNote: 'Du erhältst sofort eine Bestätigung per E-Mail und kannst die Erklärung speichern oder drucken.',
          doneH: 'Deine Kündigung ist eingegangen.', doneP: 'Hier ist deine Kündigungserklärung. Eine Bestätigung mit denselben Angaben haben wir dir zusätzlich per E-Mail geschickt.',
          decl: 'Kündigungserklärung', received: 'Eingegangen am', effective: 'Wirksam zum', effectiveVal: 'Ende des bezahlten Zeitraums', ref: 'Referenz', type: 'Art', why: 'Grund',
          print: 'Speichern / Drucken', noMail: 'Keine E-Mail bekommen? Schau im Spam-Ordner nach oder schreib an hello@trainwithbuse.com.',
          errFields: 'Bitte fülle Name und eine gültige E-Mail-Adresse aus.', errReason: 'Bitte gib für eine außerordentliche Kündigung einen Grund an.',
          errServer: 'Das hat gerade nicht geklappt. Bitte versuch es noch einmal oder schreib an hello@trainwithbuse.com.', errMany: 'Zu viele Versuche. Bitte warte ein paar Minuten.', berlin: 'Uhr (Berlin)' },
    en: { h1: 'Cancel your membership here', intro: 'Cancel your membership without logging in.', name: 'Name', email: 'Email address of your account', contract: 'Contract',
          contractVal: 'Live Classes (membership)', kind: 'Type of cancellation', ord: 'Ordinary cancellation', ordSub: 'at the end of the paid period',
          extra: 'Extraordinary cancellation', extraSub: 'for an important reason, with explanation', reason: 'Reason', reasonPh: 'Please describe the important reason',
          next: 'Continue', confirmH: 'Please confirm your cancellation.', confirmBtn: 'Cancel now', back: 'Edit details', confirmNote: "You'll get a confirmation email right away and can save or print the declaration.",
          doneH: 'Your cancellation has been received.', doneP: 'This is your cancellation declaration. We have also sent you a confirmation email with the same details.',
          decl: 'Cancellation declaration', received: 'Received on', effective: 'Effective', effectiveVal: 'End of the paid period', ref: 'Reference', type: 'Type', why: 'Reason',
          print: 'Save / Print', noMail: "No email? Check your spam folder or write to hello@trainwithbuse.com.",
          errFields: 'Please enter your name and a valid email address.', errReason: 'Please give a reason for an extraordinary cancellation.',
          errServer: "That didn't work just now. Please try again, or email hello@trainwithbuse.com.", errMany: 'Too many attempts. Please wait a few minutes.', berlin: '(Berlin time)' },
    tr: { h1: 'Üyeliğini buradan iptal et', intro: 'Üyeliğini giriş yapmadan iptal et.', name: 'Ad Soyad', email: 'Hesabının e-posta adresi', contract: 'Sözleşme',
          contractVal: 'Live Classes (üyelik)', kind: 'İptal türü', ord: 'Olağan fesih', ordSub: 'ödenmiş dönemin sonunda',
          extra: 'Olağanüstü fesih', extraSub: 'haklı bir nedenle, gerekçeli', reason: 'Gerekçe', reasonPh: 'Lütfen haklı nedeni açıkla',
          next: 'Devam', confirmH: 'Lütfen iptalini onayla.', confirmBtn: 'Şimdi iptal et', back: 'Bilgileri düzenle', confirmNote: 'Hemen bir onay e-postası alırsın; beyanı kaydedebilir veya yazdırabilirsin.',
          doneH: 'İptal talebin alındı.', doneP: 'İptal beyanın aşağıda. Aynı bilgileri içeren bir onay e-postası da gönderdik.',
          decl: 'İptal beyanı', received: 'Alınma tarihi', effective: 'Geçerlilik', effectiveVal: 'Ödenmiş dönemin sonu', ref: 'Referans', type: 'Tür', why: 'Gerekçe',
          print: 'Kaydet / Yazdır', noMail: 'E-posta gelmedi mi? Spam klasörüne bak ya da hello@trainwithbuse.com adresine yaz.',
          errFields: 'Lütfen adını ve geçerli bir e-posta adresi gir.', errReason: 'Olağanüstü fesih için lütfen bir gerekçe yaz.',
          errServer: 'Şu an olmadı. Lütfen tekrar dene ya da hello@trainwithbuse.com adresine yaz.', errMany: 'Çok fazla deneme. Lütfen birkaç dakika bekle.', berlin: '(Berlin saati)' },
  }[lang];
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const box = document.getElementById('cancelApp');
  let form = { name: '', email: '', kind: 'ordentlich', reason: '' };

  function declaration(d) {
    const row = (k, v) => `<dt>${esc(k)}</dt><dd>${v}</dd>`;
    return `<section class="decl" id="declaration"><h2>${esc(T.decl)}</h2><dl>
      ${d.received_at ? row(T.received, `${esc(d.received_at)} ${esc(T.berlin)}`) : ''}
      ${row(T.name, esc(d.name))}${row('E-Mail', esc(d.email))}${row(T.contract, esc(T.contractVal))}
      ${row(T.type, esc(d.kind === 'ausserordentlich' ? T.extra : T.ord))}${d.reason ? row(T.why, esc(d.reason)) : ''}
      ${row(T.effective, esc(T.effectiveVal))}${d.reference ? row(T.ref, esc(d.reference)) : ''}</dl></section>`;
  }

  function step1(error) {
    box.innerHTML = `<h1>${esc(T.h1)}</h1><p>${esc(T.intro)}</p>
      <form id="f" novalidate>
        <label for="cName">${esc(T.name)}</label><input id="cName" autocomplete="name" maxlength="200" required value="${esc(form.name)}">
        <label for="cEmail">${esc(T.email)}</label><input id="cEmail" type="email" autocomplete="email" maxlength="320" required value="${esc(form.email)}">
        <label>${esc(T.contract)}</label><div class="static">${esc(T.contractVal)}</div>
        <fieldset><legend>${esc(T.kind)}</legend>
          <label class="radio"><input type="radio" name="kind" value="ordentlich" ${form.kind === 'ordentlich' ? 'checked' : ''}><span>${esc(T.ord)}<small>${esc(T.ordSub)}</small></span></label>
          <label class="radio"><input type="radio" name="kind" value="ausserordentlich" ${form.kind === 'ausserordentlich' ? 'checked' : ''}><span>${esc(T.extra)}<small>${esc(T.extraSub)}</small></span></label>
        </fieldset>
        <div id="reasonBox" ${form.kind === 'ausserordentlich' ? '' : 'hidden'}><label for="cReason">${esc(T.reason)} <span class="req">*</span></label>
          <textarea id="cReason" maxlength="4000" placeholder="${esc(T.reasonPh)}">${esc(form.reason)}</textarea></div>
        <input type="text" name="website" id="cWebsite" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
        ${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}
        <button type="submit" class="big-btn">${esc(T.next)}</button></form>`;
    const f = document.getElementById('f');
    f.querySelectorAll('input[name=kind]').forEach(r => r.onchange = () => { document.getElementById('reasonBox').hidden = r.value !== 'ausserordentlich' || !r.checked; });
    f.onsubmit = e => {
      e.preventDefault();
      const kind = f.querySelector('input[name=kind]:checked').value;
      form = { name: f.cName.value.trim(), email: f.cEmail.value.trim(), kind,
               reason: kind === 'ausserordentlich' ? document.getElementById('cReason').value.trim() : '', website: f.cWebsite.value };
      if (!form.name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) return step1(T.errFields);
      if (form.kind === 'ausserordentlich' && form.reason.length < 3) return step1(T.errReason);
      step2();
    };
  }

  function step2(error) {
    box.innerHTML = `<h1>${esc(T.confirmH)}</h1>${declaration(form)}
      ${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}
      <button class="big-btn" id="go">${esc(T.confirmBtn)}</button><p class="small">${esc(T.confirmNote)}</p>
      <button class="link" id="edit">${esc(T.back)}</button>`;
    document.getElementById('edit').onclick = () => step1();
    document.getElementById('go').onclick = async e => {
      e.currentTarget.disabled = true;
      try {
        const res = await fetch(MEMBER_API + '/public/cancel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, lang }) });
        const data = await res.json().catch(() => ({}));
        if (res.status === 429) return step2(T.errMany);
        if (!res.ok || !data.ok) return step2(T.errServer);
        step3(data.declaration || {});
      } catch (err) {
        console.error(err);
        step2(T.errServer);
      }
    };
  }

  function step3(d) {
    box.innerHTML = `<h1>${esc(T.doneH)}</h1><p>${esc(T.doneP)}</p>${declaration({ ...form, ...d })}
      <button class="ghost-btn" onclick="window.print()">${esc(T.print)}</button><p class="small">${esc(T.noMail)}</p>`;
    window.scrollTo(0, 0);
  }

  step1();
})();
