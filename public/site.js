/* Gangavarhe-Savargaon Gram Panchayat — public site (client-side router, no build step) */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  };
  let lang = store.get('lang', 'mr');
  const t = (mr, en) => lang === 'en' && en ? en : mr;
  const fmtDate = iso => { if (!iso) return ''; const [y, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
  const fmtDT = iso => iso ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  let tt; const toast = m => { const el = $('#toast'); el.textContent = m; el.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => el.classList.remove('show'), 3000); };

  async function api(method, url, body) {
    const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || t('काहीतरी चुकले. पुन्हा प्रयत्न करा.', 'Something went wrong. Please try again.'));
    return j;
  }
  const A = f => '/assets/' + f;
  // Server feature flags (is email OTP available?), fetched once.
  let cfgP = null;
  const getConfig = () => cfgP || (cfgP = api('GET', '/api/public/config').catch(() => ({ emailOtp: false })));

  // ======================= DATA =======================
  const MINISTERS = [
    ['devndra-fadanvis.jpg', 'देवेंद्र फडणवीस', 'मुख्यमंत्री, महाराष्ट्र राज्य'],
    ['eknath-shinde.avif', 'एकनाथ शिंदे', 'उपमुख्यमंत्री, महाराष्ट्र राज्य (नगरविकास व गृहनिर्माण)'],
    ['sunetra-ajit-pawar.jpg', 'सुनेत्रा अजित पवार', 'उपमुख्यमंत्री, महाराष्ट्र राज्य (राज्य उत्पादन शुल्क, क्रीडा व युवक कल्याण, अल्पसंख्याक विकास)'],
    ['omkar-pawar.jpg', 'ओमकार पवार (भा.प्र.से.)', 'मुख्य कार्यकारी अधिकारी, जिल्हा परिषद नाशिक']
  ];
  const OFFICIALS = [
    ['laxman-bendkule.jpeg', 'लक्ष्मण बेंडकुळे', 'सरपंच'],
    ['human.jpg', 'रोहिणी गाडे', 'उप सरपंच'],
    ['prashant-kanade.jpeg', 'मा.श्री. प्रशांत बंकट कानडे', 'ग्राम विकास अधिकारी']
  ];
  const WORKS = [
    ['bt.webp', 'ग्रामीण शौचालय कार्यक्रम', '15 वा वित्त आयोग योजना अंतर्गत वैयक्तिक शौचालय बांधकाम'],
    ['wt.webp', 'जलशुद्धीकरण व पाण्याची टाकी', 'गावात पाणीपुरवठा सुधारणा'],
    ['mf.webp', 'डास मुक्ती प्रतिबंध', 'गावात स्वच्छता व डास नियंत्रण'],
    ['vs.webp', 'विविध शेड', 'ग्रुप ग्रामपंचायत गंगावऱ्हे सावरगाव ता.जि.नाशिक येथील दशक्रिया विधी शेड'],
    ['ps.webp', 'प्राथमिक शाळा', 'विद्यार्थ्यांसाठी सुविधा'],
    ['sp.webp', 'सौर पोल', 'ऊर्जा बचत व प्रकाश व्यवस्था']
  ];
  const COMMITTEE = [
    ['senior', 'श्री. लक्ष्मण जगन्नाथ बेंडकुळे', 'सरपंच', 'LB'], ['senior', 'सौ. रोहिणी विनायक गाडे', 'उपसरपंच', 'RG'],
    ['officer', 'श्री. प्रशांत बंकट कानडे', 'ग्रामपंचायत अधिकारी', 'PK'],
    ['member', 'श्री. राजा राजाराम ढोंगडे', 'सदस्य', 'RD'], ['member', 'श्री. नितिन छगन ढोंगडे', 'सदस्य', 'ND'],
    ['member', 'सौ. अर्चना विजय दांडे', 'सदस्या', 'AD'], ['member', 'श्री. प्रकाश तानाजीराव ढोंगडे', 'सदस्य', 'PD'],
    ['member', 'श्री. संजय हिरामण गोटारणे', 'सदस्य', 'SG'], ['member', 'सौ. अंजना दीपक बेंडकुळे', 'सदस्या', 'AB'],
    ['member', 'सौ. रुपाली सतीश मोरे', 'सदस्या', 'RM'], ['member', 'सौ. उषा रोहिदास गोटारणे', 'सदस्या', 'UG'],
    ['staff', 'श्री. मोतीराम दामू बेंडकुळे', 'वसुली लिपिक', 'MB'], ['staff', 'श्री. विनोद चंदू गोटारणे', 'पाणी पुरवठा कर्मचारी', 'VG'],
    ['staff', 'श्री. धनंजय रामू बेंडकुळे', 'पाणी पुरवठा कर्मचारी', 'DB']
  ];
  const PILLARS = [
    ['💧', 'पाणी आणि आरोग्य', 'स्वच्छ आणि सुरक्षित पाणीपुरवठा सुनिश्चित करणे, स्वच्छतेसाठी प्रभावी उपाययोजना राबवणे आणि निरोगी जीवनशैलीसाठी जनजागृती वाढवणे हा हेतू आहे.'],
    ['🏢', 'प्रशासन व्यवस्थापन', 'पारदर्शक, प्रभावी आणि जबाबदार कार्यशैली. शाश्वत योजना राबवणे, संसाधनांचे योग्य नियोजन आणि गावकऱ्यांच्या सहभागाने प्रशासन अधिक प्रभावी बनवणे.'],
    ['⚡', 'ऊर्जा व्यवस्थापन', 'विश्वसनीय वीजपुरवठा सुनिश्चित करणे, सौरऊर्जेसारख्या नवीकरणीय ऊर्जा स्रोतांचा वापर प्रोत्साहित करणे आणि पर्यावरणपूरक समुदाय घडवणे.'],
    ['📚', 'शिक्षण व कौशल्य विकास', 'सर्व मुलांना दर्जेदार शिक्षण, साक्षरता दर सुधारणे आणि व्होकेशनल प्रोग्राम्स, डिजिटल लर्निंगद्वारे युवा व महिलांना सक्षम करणे.'],
    ['💎', 'जवाबदारी व पारदर्शकता', 'सर्व निर्णय, निधी आणि विकास कार्ये सार्वजनिकांपर्यंत खुलेपणे पोहोचवणे. नागरिक सहभाग आणि नियमित अहवालाद्वारे विश्वासार्ह शासन.']
  ];
  const CSC = [
    ['Ayushman Bharat Yojana', 'Health Department', 'Beneficiary Registration', 'PMJAY', 'beneficiary.nha.gov.in'],
    ['Ayushman Bharat Yojana', 'Health Department', 'Ayushman Card Print', 'PMJAY', 'beneficiary.nha.gov.in'],
    ['PM Kisan Maandhan Yojana', 'Dept. of Agriculture', 'Farmer Registration', 'PMKMY', 'maandhan.in'],
    ['PM Kisan Maandhan Yojana', 'Dept. of Agriculture', 'Honorarium', 'PMKMY', 'maandhan.in'],
    ['Pradhan Mantri Awas Yojana', 'Housing Department', 'Housing Application', 'PMAY', 'pmaymis.gov.in'],
    ['Mahatma Gandhi NREGA', 'Rural Development', 'Job Card Registration', 'MGNREGA', 'nrega.nic.in']
  ];
  const SCHEMES = [
    ['arth', '१. विशेष अर्थ सहाय्य योजना', [['संजय गांधी योजना', ['₹1500 मदत', 'वृद्ध लाभ', 'आधार आवश्यक']], ['श्रावण बाळ योजना', ['ज्येष्ठ नागरिक', '₹1500', 'ओळखपत्र']], ['राष्ट्रीय वृद्ध योजना', ['BPL', 'वृद्ध लाभ', 'आधार']]]],
    ['awas', '२. आवास योजना', [['PMAY-G', ['₹1.2 लाख', 'ग्रामीण घर']], ['शहरी आवास', ['₹2.5 लाख', 'शहरी']], ['आदिवासी आवास', ['₹1.2 लाख', 'ST लाभ']]]],
    ['arogya', '३. आरोग्य योजना', [['PMJAY', ['₹5 लाख', 'फ्री उपचार']]]],
    ['krushi', '४. कृषी योजना', [['पीक विमा', ['विमा', 'नुकसान भरपाई']], ['PM-KISAN', ['₹6000', 'DBT']], ['महाडीबीटी', ['अनुदान', 'शेतकरी']]]],
    ['pashu', '५. पशुपालन योजना', [['दुध योजना', ['अनुदान', 'जनावर']], ['शेळी योजना', ['शेळी', 'अनुदान']]]],
    ['urja', '६. ऊर्जा योजना', [['सोलर योजना', ['सौर पंप', 'अनुदान']]]],
    ['mahila', '७. महिला व बाल', [['माझी लाडकी', ['महिला', '₹1500']], ['मातृत्व योजना', ['गर्भवती', 'अनुदान']]]],
    ['rojgar', '८. रोजगार योजना', [['मनरेगा', ['100 दिवस काम', 'रोजगार']]]]
  ];
  const SCHEME_CATS = [['all', 'सर्व योजना'], ['arth', 'अर्थ सहाय्य'], ['awas', 'आवास'], ['arogya', 'आरोग्य'], ['krushi', 'कृषी'], ['pashu', 'पशुपालन'], ['urja', 'ऊर्जा'], ['mahila', 'महिला व बाल'], ['rojgar', 'रोजगार']];
  const RTI = [['जन्म दाखले', '2023-24', 45, 42, 3], ['मृत्यू दाखले', '2023-24', 28, 28, 0], ['रहिवास दाखले', '2023-24', 112, 109, 3], ['विवाह दाखले', '2023-24', 18, 18, 0], ['संपत्ती कर', '2023-24', 234, 220, 14]];
  const ACTIVITIES = [
    ['activity.webp', 'पर्यावरण उपक्रम', 'रौप्य महोत्सवी वर्षात २५,००० झाडांची लागवड', 'सुला विनयार्ड्सने सामाजिक बांधिलकी उपक्रम अंतर्गत २५,००० वृक्षरोपण करून पर्यावरणपूरक उपक्रम राबविला. या उपक्रमात अंजन, बाभूळ, करंज, खैर, चिंच, सीताफळ, हिरडा, पिंपळ, आंबा, वड, जांभूळ, अशोक व इतर २५ हून अधिक प्रजातींच्या स्थानिक झाडांचा समावेश आहे.', 'activity1.webp'],
    ['meeting.webp', 'शासकीय बैठक', 'महाराष्ट्र राज्य सहकारी व आदिवासी विकास बैठक', 'महाराष्ट्र राज्य सहकारी व आदिवासी विकास महामंडळ आयोजित या बैठकीत विविध जिल्ह्यांतील अधिकारी, पदाधिकारी व प्रतिनिधी सहभागी झाले. ग्रामविकास, आदिवासी क्षेत्रातील उपक्रम व शाश्वत विकासावर विविध मुद्द्यांवर चर्चा झाली.'],
    ['independce-day.webp', 'राष्ट्रीय सण', 'स्वातंत्र्यदिनाच्या निमित्ताने ग्रामपंचायतीत ध्वजवंदन सोहळा', 'गावातील ग्रामपंचायत कार्यालयात स्वातंत्र्यदिनाच्या निमित्ताने ध्वजवंदनाचा भव्य सोहळा पार पडला. ग्रामपंचायतीचे पदाधिकारी, महिला बचतगट, शाळकरी मुले, नागरिक आणि ग्रामस्थ मोठ्या उत्साहात सहभागी झाले.', 'independce-day1.webp']
  ];

  // Certificate services: info page + application form definition.
  const CERTS = {
    birth: {
      icon: '📄', mr: 'जन्म प्रमाणपत्र', en: 'Birth Certificate', fee: '₹20', time: '2–3 दिवस',
      docs: ['बाळाचा जन्म नोंद', 'पालकांचा आधार कार्ड', 'रुग्णालय प्रमाणपत्र'],
      fields: [['h', 'मुलाची माहिती / Child details'], ['childName', 'मुलाचे पूर्ण नाव / Child full name', 1], ['dob', 'जन्म दिनांक / Date of birth', 1, 'date'],
        ['gender', 'लिंग / Gender', 0, 'select', ['', 'मुलगा / Male', 'मुलगी / Female', 'इतर / Other']], ['birthPlace', 'जन्म ठिकाण (रुग्णालय/गाव) / Place of birth'],
        ['h', 'पालकांची माहिती / Parent details'], ['motherName', 'आईचे नाव / Mother name', 1], ['fatherName', 'वडिलांचे नाव / Father name', 1],
        ['aadhaar', 'पालकाचा आधार क्रमांक / Parent Aadhaar', 0, 'aadhaar'], ['address', 'पत्ता / Address', 0, 'textarea']]
    },
    death: {
      icon: '🕊️', mr: 'मृत्यू प्रमाणपत्र', en: 'Death Certificate', fee: '₹20', time: '2–3 दिवस',
      docs: ['मृतकाचा मृत्यू नोंद', 'अर्जदाराचे आधार कार्ड', 'रुग्णालय प्रमाणपत्र (असल्यास)'],
      fields: [['h', 'मृत व्यक्तीची माहिती / Deceased details'], ['deceasedName', 'मृत व्यक्तीचे नाव / Deceased name', 1], ['dod', 'मृत्यू दिनांक / Date of death', 1, 'date'],
        ['deathPlace', 'मृत्यू ठिकाण / Place of death'], ['age', 'वय / Age'],
        ['h', 'अर्जदाराची माहिती / Applicant details'], ['applicantName', 'अर्जदाराचे नाव / Applicant name', 1], ['relation', 'नाते / Relation'],
        ['aadhaar', 'अर्जदाराचा आधार / Applicant Aadhaar', 0, 'aadhaar'], ['address', 'पत्ता / Address', 0, 'textarea']]
    },
    residence: {
      icon: '🏠', mr: 'रहिवासी प्रमाणपत्र', en: 'Residence Certificate', fee: '₹20', time: '2–3 दिवस',
      docs: ['मालमत्ता / घर नोंद', 'आधार कार्ड', 'पत्त्याचा पुरावा'],
      fields: [['h', 'अर्जदाराची माहिती / Applicant details'], ['applicantName', 'अर्जदाराचे पूर्ण नाव / Full name', 1], ['fatherName', 'वडिलांचे/पतीचे नाव / Father or husband name'],
        ['dob', 'जन्म दिनांक / Date of birth', 0, 'date'], ['aadhaar', 'आधार क्रमांक / Aadhaar', 0, 'aadhaar'],
        ['years', 'गावात किती वर्षांपासून राहता / Years of residence'], ['purpose', 'प्रमाणपत्राचा उद्देश / Purpose'],
        ['address', 'पूर्ण पत्ता / Full address', 1, 'textarea']]
    },
    marriage: {
      icon: '💍', mr: 'विवाह नोंदणी प्रमाणपत्र', en: 'Marriage Registration Certificate', fee: 'कार्यालयात चौकशी करा / Ask at office', time: '७–१० दिवस (पडताळणीनंतर)',
      docs: ['वधू व वराचे आधार कार्ड', 'वयाचा पुरावा (जन्म दाखला / शाळा सोडल्याचा दाखला)', 'लग्नपत्रिका', 'वधू व वराचे पासपोर्ट फोटो', 'तीन साक्षीदारांचे ओळखपत्र', 'विवाह लावणाऱ्या पुरोहिताचे प्रमाणपत्र', 'रहिवासी पुरावा'],
      fields: [
        ['h', 'पतीची माहिती / Husband details'], ['hNameMr', 'पतीचे पूर्ण नाव (मराठी)', 1], ['hNameEn', 'Husband full name (English)', 1, 'upper'],
        ['hDob', 'जन्म दिनांक / Date of birth', 0, 'date'], ['hAadhaar', 'आधार क्रमांक / Aadhaar', 0, 'aadhaar'],
        ['hAddrMr', 'पत्ता (मराठी)', 0, 'text', null, 'उदा. गंगावऱ्हे तालुका नाशिक जिल्हा नाशिक'], ['hAddrEn', 'Address (English)', 0, 'upper', null, 'e.g. GANGAVARHE TAL NASHIK DIST NASHIK'],
        ['hPhoto', 'पतीचा फोटो / Husband photo', 0, 'photo'],
        ['h', 'पत्नीची माहिती / Wife details'], ['wNameMr', 'पत्नीचे पूर्ण नाव (मराठी)', 1], ['wNameEn', 'Wife full name (English)', 1, 'upper'],
        ['wDob', 'जन्म दिनांक / Date of birth', 0, 'date'], ['wAadhaar', 'आधार क्रमांक / Aadhaar', 0, 'aadhaar'],
        ['wAddrMr', 'पत्ता (मराठी)'], ['wAddrEn', 'Address (English)', 0, 'upper'],
        ['wPhoto', 'पत्नीचा फोटो / Wife photo', 0, 'photo'],
        ['h', 'विवाहाची माहिती / Marriage details'], ['marDate', 'विवाह दिनांक / Date of marriage', 1, 'date'],
        ['marPlaceMr', 'विवाह स्थळ (मराठी)'], ['marPlaceEn', 'Place of marriage (English)', 0, 'upper'],
        ['h', 'संपर्क / Contact'], ['applicantName', 'अर्जदाराचे नाव / Applicant name']
      ]
    }
  };

  // ======================= LAYOUT HELPERS =======================
  // Main tabs (same order in the nav, the footer and the home page quick links).
  // [route, Marathi, English, icon, Marathi description, English description, banner image]
  const TABS = [
    ['/', 'मुख्यपृष्ठ', 'Home'],
    ['/aboutus', 'गावाविषयी', 'About Village', '🏡', 'गावाचा इतिहास, लोकसंख्या व स्मार्ट व्हिलेज', 'History, population & smart village', 'wt.webp'],
    ['/admin-committee', 'प्रशासन', 'Administration', '🏛️', 'पदाधिकारी, सदस्य व कर्मचारी', 'Office bearers, members & staff', 'meeting.webp'],
    ['/education', 'शिक्षण', 'Education', '🎓', 'शाळा व अंगणवाडी माहिती', 'Schools & anganwadi', 'gangavarhe-school1.webp'],
    ['/schemes', 'योजना', 'Schemes', '📋', 'शासकीय योजनांची माहिती', 'Government schemes', ''],
    ['/activity', 'उपक्रम', 'Initiatives', '🌱', 'विकास कामे व कार्यक्रम', 'Development works & events', 'activity.webp'],
    ['/gallery', 'गॅलरी', 'Gallery', '🖼️', 'गावातील उपक्रमांचे फोटो', 'Photos of village activities', 'independce-day.webp'],
    ['/citizen-portal', 'सेवा', 'Services', '💻', 'प्रमाणपत्रे, अर्ज, स्थिती व पडताळणी', 'Certificates, applications, tracking', ''],
    ['/rti', 'माहितीचा अधिकार', 'RTI', '📑', 'माहितीचा अधिकार अर्ज व आकडेवारी', 'Right to Information', '']
  ];
  // Pages that are not tabs themselves light up the tab they belong to.
  const tabOf = p => /certificate|apply|track|grievance|citizen-portal/.test(p) ? '/citizen-portal'
    : p === '/smart-village' ? '/aboutus' : TABS.some(x => x[0] === p) ? p : '';
  let curPath = '/';
  // Inner page: blue banner with breadcrumbs, then the content sheet.
  const page = (title, sub, body) => {
    const tab = TABS.find(x => x[0] === tabOf(curPath));
    const bg = tab && tab[6] ? ` style="background-image:url('${A(tab[6])}')"` : '';
    const crumbs = [`<a href="/" data-link>${t('मुख्यपृष्ठ', 'Home')}</a>`];
    if (tab && tab[0] !== '/') crumbs.push(tab[0] === curPath ? `<span>${t(tab[1], tab[2])}</span>` : `<a href="${tab[0]}" data-link>${t(tab[1], tab[2])}</a>`);
    if (!tab || tab[0] !== curPath) crumbs.push(`<span>${title}</span>`);
    return `<section class="page-hero${bg ? '' : ' plain'}"${bg}><div class="page-hero-shade"></div><div class="container page-hero-in">
        <nav class="crumbs" aria-label="Breadcrumb">${crumbs.join('<span>›</span>')}</nav>
        <h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div></section>
      <div class="sheet"><div class="container">${body}</div></div>`;
  };
  const head = (h, sub) => `<div class="section-head"><h2>${h}</h2>${sub ? `<p>${sub}</p>` : ''}</div>`;
  const more = (href, label) => `<div class="more"><a href="${href}" data-link class="btn btn-navy">${label || t('सर्व पहा →', 'View all →')}</a></div>`;
  const YASHOGATHA = `<ol style="padding-left:20px;margin:0"><li>ग्रामसेवक नाव:- श्री. प्रविण बंडू कांकरे</li><li>जन्म तारीख:- 05/04/1990</li><li>शिक्षण:- बी.एस्सी., एम.ए.</li><li>सेवा रुजू दिनांक:- 07/03/2013</li></ol>`;
  const GALLERY = [
    ['activity.webp', 'पर्यावरण उपक्रम — वृक्षलागवड', 'Environment — tree plantation'], ['activity1.webp', 'पर्यावरण उपक्रम', 'Environment drive'],
    ['independce-day.webp', 'स्वातंत्र्यदिन ध्वजवंदन', 'Independence Day flag hoisting'], ['independce-day1.webp', 'स्वातंत्र्यदिन सोहळा', 'Independence Day'],
    ['meeting.webp', 'शासकीय बैठक', 'Government meeting'], ['gangavarhe-school1.webp', 'सर्वज्ञ माध्यमिक विद्यालय', 'Secondary school'],
    ['gangavarhe-school2.webp', 'जिल्हा परिषद प्राथमिक शाळा', 'ZP primary school'], ['gangavarhe-anganwadi.webp', 'अंगणवाडी', 'Anganwadi'],
    ['wt.webp', 'जलशुद्धीकरण व पाण्याची टाकी', 'Water purification & tank'], ['bt.webp', 'वैयक्तिक शौचालय बांधकाम', 'Household toilets'],
    ['vs.webp', 'दशक्रिया विधी शेड', 'Community shed'], ['sp.webp', 'सौर पोल', 'Solar street lights'],
    ['ps.webp', 'प्राथमिक शाळा सुविधा', 'Primary school facilities'], ['mf.webp', 'डास मुक्ती प्रतिबंध', 'Mosquito control'],
    ['yashogatha.webp', 'यशोगाथा', 'Success story']
  ];
  const galleryHtml = list => `<div class="gallery">${list.map(([img, mr, en], i) =>
    `<button type="button" data-lb="${i}"><img src="${A(img)}" alt="${esc(t(mr, en))}" loading="lazy"><figcaption>${esc(t(mr, en))}</figcaption></button>`).join('')}</div>`;
  const worksHtml = list => `<div class="works">${list.map(([img, h, p]) =>
    `<article class="work"><div class="work-img"><img src="${A(img)}" alt="${esc(h)}" loading="lazy"><span>${t('ग्रामपंचायत', 'Gram Panchayat')}</span></div><div class="work-body"><h3>${h}</h3><p>${p}</p></div></article>`).join('')}</div>`;
  const leadersHtml = list => `<div class="leaders">${list.map(([img, n, r]) =>
    `<div class="leader"><div class="leader-photo"><img src="${A(img)}" alt="${esc(n)}" loading="lazy"></div><div class="leader-body"><h3>${n}</h3><span>${r}</span></div></div>`).join('')}</div>`;

  // ======================= PAGES =======================
  const pages = {};

  const SLIDES = ['activity.webp', 'independce-day.webp', 'meeting.webp', 'gangavarhe-school1.webp'];
  const NEWS = [
    ['💍 विवाह नोंदणी आता ऑनलाइन — QR पडताळणीसह प्रमाणपत्र', '💍 Marriage registration is now online — certificates with QR verification'],
    ['🔎 अर्जाची स्थिती टोकन नंबरने ऑनलाइन तपासा', '🔎 Track your application online with your token number'],
    ['🌳 रौप्य महोत्सवी वर्षात २५,००० झाडांची लागवड', '🌳 25,000 trees planted in the silver jubilee year'],
    ['🇮🇳 स्वातंत्र्यदिनानिमित्त ग्रामपंचायतीत ध्वजवंदन सोहळा', '🇮🇳 Flag hoisting at the Gram Panchayat on Independence Day'],
    ['🚰 जलशुद्धीकरण व पाण्याची टाकी — गावात पाणीपुरवठा सुधारणा', '🚰 Water purification plant & tank — better water supply'],
    ['☀️ सौर पोल — ऊर्जा बचत व प्रकाश व्यवस्था', '☀️ Solar street lights — energy saving'],
    ['⚠️ तक्रार ऑनलाइन नोंदवा — ३ ते ७ दिवसांत कार्यवाही', '⚠️ Register grievances online — action in 3–7 days']
  ];
  pages['/'] = () => {
    const news = NEWS.map(([m, e]) => `<span>${esc(t(m, e))}</span>`).join('');
    return `<section class="hero">
      <div class="hero-slides">${SLIDES.map((img, i) => `<div class="slide${i ? '' : ' active'}" style="background-image:url('${A(img)}')"></div>`).join('')}</div>
      <div class="hero-shade"></div>
      <div class="container hero-content">
        <span class="pill">${t('ता. जि. नाशिक · स्थापना ११ जून १९६६', 'Nashik · Est. 11 June 1966')}</span>
        <h1>${t('ग्रामपंचायत गंगावऱ्हे-सावरगाव', 'Gangavarhe-Savargaon Gram Panchayat')}</h1>
        <p>${t('स्वच्छ, हरित आणि समृद्ध गावाच्या दिशेने — नागरिकांसाठी पारदर्शक आणि डिजिटल ग्रामपंचायत.', 'Towards a clean, green and prosperous village — a transparent, digital Gram Panchayat for its citizens.')}</p>
        <div class="hero-actions"><a href="/citizen-portal" data-link class="btn btn-saffron">${t('ऑनलाइन सेवा', 'Online Services')}</a><a href="/aboutus" data-link class="btn btn-ghost">${t('गावाची माहिती', 'About the Village')}</a></div>
        <div class="hero-dots">${SLIDES.map((_, i) => `<button type="button" data-slide="${i}" class="${i ? '' : 'active'}" aria-label="Slide ${i + 1}"></button>`).join('')}</div>
      </div></section>
    <div class="ticker"><div class="container ticker-in">
      <span class="ticker-label">${t('ताज्या घडामोडी', 'Latest News')}</span>
      <div class="ticker-track"><div class="ticker-move">${news}${news}</div></div></div></div>

    <section class="section"><div class="container">
      ${head(t('ग्रामपंचायत पदाधिकारी', 'Gram Panchayat Office Bearers'), t('गावाचे नेतृत्व व प्रशासन', 'Leadership and administration of the village'))}
      ${leadersHtml(OFFICIALS)}${more('/admin-committee')}</div></section>

    <section class="section stats-band"><div class="container">
      ${head(t('दृष्टीक्षेपात गंगावऱ्हे-सावरगाव', 'Gangavarhe-Savargaon at a glance'), t('गावाची महत्त्वाची आकडेवारी', 'Key figures of the village'))}
      <div class="stats">${[['5,735', 'एकूण लोकसंख्या', 'Total population', '👥'], ['4,332', 'निवडणूक लोकसंख्या', 'Voters', '🗳️'], ['1,403', 'अनुसूचित लोकसंख्या', 'Scheduled population', '🤝'], ['२', 'गावे — गंगावऱ्हे व सावरगाव', 'Villages — Gangavarhe & Savargaon', '🏡']]
        .map(([n, m, e, i]) => `<div class="stat"><div class="stat-ic">${i}</div><b>${n}</b><span>${t(m, e)}</span></div>`).join('')}</div></div></section>

    <section class="section"><div class="container">
      ${head(t('ग्रामपंचायतीची माहिती एका क्लिकवर', 'Gram Panchayat information in one click'), t('आपल्याला हवी असलेली माहिती निवडा', 'Choose the information you need'))}
      <div class="explore">${TABS.filter(x => x[3]).map(([h, m, e, i, dm, de]) =>
        `<a href="${h}" data-link class="explore-card"><span class="em">${i}</span><h3>${t(m, e)}</h3><p>${t(dm, de)}</p><span class="go">→</span></a>`).join('')}
        <a href="/contact" data-link class="explore-card"><span class="em">📞</span><h3>${t('संपर्क', 'Contact')}</h3><p>${t('पत्ता, फोन व संदेश', 'Address, phone & messages')}</p><span class="go">→</span></a></div></div></section>

    <section class="section alt"><div class="container">
      ${head(t('ग्रामपंचायत तर्फे राबवण्यात येणारे उपक्रम', 'Works by the Gram Panchayat'), t('गावाच्या विकासासाठी सुविधा व उपक्रम', 'Facilities and works for village development'))}
      ${worksHtml(WORKS.slice(0, 3))}${more('/activity')}</div></section>

    <section class="section"><div class="container">
      ${head(t('फोटो गॅलरी', 'Photo Gallery'), t('गावातील उपक्रम व कार्यक्रम', 'Activities and events in the village'))}
      ${galleryHtml(GALLERY.slice(0, 6))}${more('/gallery')}</div></section>

    <section class="section alt"><div class="container">
      ${head(t('ऑनलाइन सेवा', 'Online Services'), t('ऑनलाइन अर्ज करा, स्थिती तपासा आणि प्रमाणपत्र पडताळा', 'Apply online, track status and verify certificates'))}
      ${serviceCards(4)}${more('/citizen-portal')}</div></section>`;
  };

  function serviceCards(limit) {
    const items = [
      ['/marriage-certificate', '💍', 'विवाह नोंदणी प्रमाणपत्र', 'Marriage Certificate', 'ऑनलाइन अर्ज करा, QR सह प्रमाणपत्र', 'Apply online, certificate with QR', 1],
      ['/birth-certificate', '📄', 'जन्म प्रमाणपत्र', 'Birth Certificate', 'जन्म नोंदणी आणि प्रमाणपत्र', 'Birth registration & certificate'],
      ['/death-certificate', '🕊️', 'मृत्यू प्रमाणपत्र', 'Death Certificate', 'ऑनलाइन उपलब्ध', 'Available online'],
      ['/residence-certificate', '🏠', 'रहिवासी प्रमाणपत्र', 'Residence Certificate', 'ऑनलाइन उपलब्ध', 'Available online'],
      ['/track', '🔎', 'अर्ज स्थिती', 'Track Application', 'टोकन नंबरने स्थिती पहा', 'Check status with your token'],
      ['/marriagecertificate', '✅', 'प्रमाणपत्र पडताळणी', 'Verify Certificate', 'विवाह प्रमाणपत्र खरे आहे का ते तपासा', 'Check a marriage certificate is genuine'],
      ['/grievance', '⚠️', 'तक्रार नोंदणी', 'Grievance', 'ऑनलाइन तक्रार नोंदवा', 'Register a complaint online'],
      ['/schemes', '📋', 'शासकीय योजना', 'Schemes', 'योजनांची माहिती', 'Government schemes']
    ];
    return `<div class="services">${items.slice(0, limit || items.length).map(([h, i, m, e, pm, pe, hl]) =>
      `<a href="${h}" data-link class="service${hl ? ' hl' : ''}"><span class="em">${i}</span><h3>${t(m, e)}</h3><p>${t(pm, pe)}</p><span class="go">${t('पुढे जा →', 'Open →')}</span></a>`).join('')}</div>`;
  }

  function contactSection() {
    return `<section class="block" id="contact"><h2 class="title">${t('संपर्क करा', 'Contact Us')}<small>${t('कार्यालयास भेट द्या किंवा खाली दिलेल्या माहितीद्वारे संपर्क करा.', 'Visit the office or reach us using the details below.')}</small></h2>
      <div class="grid g2">
        <div class="card">
          <p>📞 <b>${t('फोन', 'Phone')}:</b> <a href="tel:02346243535">(02346) 243535</a></p>
          <p>✉️ <b>${t('ईमेल', 'Email')}:</b> <a href="mailto:nsk.gangavarhe@gmail.com">nsk.gangavarhe@gmail.com</a></p>
          <p>📍 <b>${t('पत्ता', 'Address')}:</b> ग्रामपंचायत गंगावऱ्हे-सावरगाव, ता. जि. नाशिक — 422 222</p>
          <p>🕐 <b>${t('कार्यालय वेळ', 'Office hours')}:</b> ${t('सोम–शनि, सकाळी 10 – सायं 5', 'Mon–Sat, 10 AM – 5 PM')}</p>
          <a class="btn" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=Gangavarhe+Gram+Panchayat+Nashik">🗺️ ${t('Google Maps मध्ये उघडा', 'Open in Google Maps')}</a>
          <a class="btn" href="/grievance" data-link>⚠️ ${t('तक्रार नोंदवा', 'Register a grievance')}</a>
        </div>
        <form class="card form" id="contactForm" novalidate>
          <div style="grid-column:1/-1"><b>${t('संदेश पाठवा', 'Send a Message')}</b><div class="hint">${t('आम्ही १–२ कामकाजाच्या दिवसांत उत्तर देऊ', "We'll respond within 1–2 working days")}</div></div>
          <div><label>${t('पहिले नाव', 'First name')} <span class="req">*</span></label><input name="firstName" required maxlength="80"></div>
          <div><label>${t('आडनाव', 'Last name')}</label><input name="lastName" maxlength="80"></div>
          <div><label>${t('मोबाईल', 'Mobile')}</label><input name="phone" inputmode="numeric" maxlength="10"></div>
          <div><label>${t('ईमेल', 'Email')}</label><input name="email" type="email" maxlength="120"></div>
          <div class="full"><label>${t('विषय', 'Subject')}</label><select name="subject"><option value="">${t('विषय निवडा...', 'Choose…')}</option>${['जन्म प्रमाणपत्र', 'मृत्यू प्रमाणपत्र', 'रहिवास प्रमाणपत्र', 'विवाह प्रमाणपत्र', 'तक्रार', 'योजना माहिती', 'इतर'].map(s => `<option>${s}</option>`).join('')}</select></div>
          <div class="full"><label>${t('संदेश', 'Message')} <span class="req">*</span></label><textarea name="message" required maxlength="2000"></textarea></div>
          <div class="full err" id="contactErr"></div>
          <div class="full"><button class="btn primary" type="submit">✉️ ${t('संदेश पाठवा', 'Submit Message')}</button></div>
        </form>
      </div></section>`;
  }
  function bindContact() {
    const f = $('#contactForm'); if (!f) return;
    f.onsubmit = async e => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(f));
      if (!d.firstName.trim() || !d.message.trim()) { $('#contactErr').textContent = t('नाव आणि संदेश आवश्यक आहे.', 'Name and message are required.'); return; }
      const b = f.querySelector('button'); b.disabled = true; $('#contactErr').textContent = '';
      try { const r = await api('POST', '/api/public/applications', { type: 'contact', data: d }); f.reset(); toast(t('संदेश मिळाला. संदर्भ: ', 'Message received. Ref: ') + r.token); }
      catch (err) { $('#contactErr').textContent = err.message; }
      finally { b.disabled = false; }
    };
  }

  pages['/contact'] = () => page(t('संपर्क', 'Contact'), t('कार्यालयास भेट द्या किंवा संदेश पाठवा', 'Visit the office or send us a message'), contactSection());

  pages['/admin-committee'] = () => {
    const counts = { all: COMMITTEE.length, senior: 2, elected: COMMITTEE.filter(c => c[0] === 'senior' || c[0] === 'member').length };
    const groups = [['senior', 'वरिष्ठ नेतृत्व', 'Senior Leadership'], ['officer', 'अधिकारी', 'Officers'], ['member', 'सदस्य', 'Members'], ['staff', 'कर्मचारी', 'Staff']];
    return page(t('प्रशासन', 'Administration'), t('ग्रामपंचायत कार्यकारी मंडळ — नेतृत्व व प्रशासन', 'Gram Panchayat executive body — leadership and administration'), `
      <section class="block">${head(t('ग्रामपंचायत पदाधिकारी', 'Office Bearers'))}${leadersHtml(OFFICIALS)}</section>
      <section class="block" style="padding-top:0">${head(t('माननीय मंत्री', 'Hon. Ministers'))}
        <div class="leaders four">${MINISTERS.map(([img, n, r]) => `<div class="leader"><div class="leader-photo"><img src="${A(img)}" alt="${esc(n)}" loading="lazy"></div><div class="leader-body"><h3>${n}</h3><span>${r}</span></div></div>`).join('')}</div></section>
      <section class="block" style="padding-top:0">${head(t('प्रशासन समिती', 'Administrative Committee'))}<div class="grid g3" style="margin-bottom:22px">
        <div class="card stat"><b>${counts.all}</b><span>${t('एकूण सदस्य', 'Total members')}</span></div>
        <div class="card stat"><b>${counts.senior}</b><span>${t('वरिष्ठ नेतृत्व', 'Senior leadership')}</span></div>
        <div class="card stat"><b>${counts.elected}</b><span>${t('निवडून आलेले', 'Elected')}</span></div></div>
      <div class="chips" id="cchips">${[['all', 'सर्व', 'All'], ...groups].map(([k, m, e], i) => `<button data-g="${k}" class="${i ? '' : 'on'}">${t(m, e)}</button>`).join('')}</div>
      ${groups.map(([k, m, e]) => `<div data-group="${k}"><h3 style="color:var(--navy)">${t(m, e)}</h3><div class="grid g4" style="margin-bottom:22px">${COMMITTEE.filter(c => c[0] === k)
        .map(([, n, r, ini]) => `<div class="card member"><div class="avatar">${ini}</div><h3>${n}</h3><p>${r}</p></div>`).join('')}</div></div>`).join('')}
      </section>
      <section class="block" style="padding-top:0">${head(t('आमची यशोगाथा', 'Our Success Story'))}
      <div class="grid g2">
        <div class="card"><h3 style="margin-top:0;color:var(--navy)">आदर्श ग्रामसेवक पुरस्कार सन २०२३ - २०२४ सेवा विशेष कामगिरी</h3>
          ${YASHOGATHA}</div>
        <div class="grid" style="grid-template-columns:1fr 1fr;gap:12px"><img src="${A('yashogatha.webp')}" alt="" loading="lazy" class="rounded-img"><img src="${A('yashogatha1.webp')}" alt="" loading="lazy" class="rounded-img"></div>
      </div></section>`);
  };
  function bindCommittee() {
    $$('#cchips button').forEach(b => b.onclick = () => {
      $$('#cchips button').forEach(x => x.classList.toggle('on', x === b));
      $$('[data-group]').forEach(g => g.style.display = b.dataset.g === 'all' || g.dataset.group === b.dataset.g ? '' : 'none');
    });
  }

  pages['/smart-village'] = () => page(t('स्मार्ट व्हिलेज गंगावऱ्हे-सावरगाव', 'Smart Village Gangavarhe-Savargaon'),
    t('डिजिटल तंत्रज्ञानाने सुसज्ज गाव — ई-सेवा, पारदर्शकता, नागरिक सहभाग आणि टिकाऊ विकास', 'A digitally enabled village — e-services, transparency, participation and sustainable growth'), `
    <section class="block"><div class="grid g3" style="margin-bottom:26px">
      <div class="card stat"><b>5</b><span>${t('मूलभूत आधारस्तंभ', 'Core pillars')}</span></div>
      <div class="card stat"><b>100%</b><span>${t('डिजिटल सेवा', 'Digital services')}</span></div>
      <div class="card stat"><b>24×7</b><span>${t('नागरिक सहभाग', 'Citizen participation')}</span></div></div>
    <h2 class="title">${t('आमचा स्मार्ट प्रवास', 'Our Smart Journey')}<small>${t('डिजिटल ग्रामपंचायत मार्गदर्शक तत्त्वे आणि ५ मूलभूत आधारस्तंभ', 'Digital Gram Panchayat guidelines and 5 core pillars')}</small></h2>
    <div class="grid g3">${PILLARS.map(([i, h, p]) => `<div class="card"><div style="font-size:34px">${i}</div><h3 style="margin:6px 0">${h}</h3><p style="margin:0;color:var(--muted)">${p}</p></div>`).join('')}</div></section>`);

  pages['/citizen-portal'] = () => page(t('सेवा', 'Services'),
    t('सरकारी योजना, प्रमाणपत्रे आणि डिजिटल सेवा एकाच ठिकाणी — जलद, सोपे, पारदर्शक.', 'Government schemes, certificates and digital services in one place — fast, simple, transparent.'), `
    <section class="block"><h2 class="title">${t('ग्रामपंचायत प्रमाणपत्रे', 'Gram Panchayat Certificates')}</h2>${serviceCards()}</section>
    <section class="block" style="padding-top:0"><h2 class="title">${t('CSC सेवा', 'CSC Services')}</h2>
      <input id="cscSearch" placeholder="🔍 ${t('योजना शोधा…', 'Search services…')}" style="max-width:420px;display:block;margin:0 auto 16px">
      <div class="table-wrap"><table><thead><tr><th>${t('क्र.', 'No.')}</th><th>Scheme Name</th><th>Department</th><th>Service</th><th>Portal</th><th>Website</th></tr></thead>
      <tbody id="cscRows">${CSC.map((r, i) => `<tr><td>${i + 1}</td><td><b>${r[0]}</b></td><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td><td><a href="https://${r[4]}" target="_blank" rel="noopener">${r[4]} ↗</a></td></tr>`).join('')}</tbody></table></div></section>`);
  function bindCsc() {
    const s = $('#cscSearch'); if (!s) return;
    s.oninput = () => { const q = s.value.toLowerCase(); $$('#cscRows tr').forEach(tr => tr.style.display = tr.textContent.toLowerCase().includes(q) ? '' : 'none'); };
  }

  pages['/schemes'] = () => page(t('ग्रामपंचायत योजना माहिती पोर्टल', 'Government Schemes'), t('महाराष्ट्र शासनाच्या विविध योजनांची संपूर्ण माहिती', 'Information about Maharashtra Government schemes'), `
    <section class="block"><div class="chips" id="schips">${SCHEME_CATS.map(([k, n], i) => `<button data-c="${k}" class="${i ? '' : 'on'}">${n}</button>`).join('')}</div>
    ${SCHEMES.map(([k, h, list]) => `<div data-cat="${k}" style="margin-bottom:24px"><h3 style="color:var(--navy)">${h}</h3><div class="grid g3">${list.map(([n, pts]) =>
      `<div class="card"><h3 style="margin:0 0 6px;font-size:16px">${n}</h3><ul style="margin:0 0 8px;padding-left:18px;color:var(--muted)">${pts.map(p => `<li>${p}</li>`).join('')}</ul><a href="https://mahaonline.gov.in" target="_blank" rel="noopener">mahaonline.gov.in ↗</a></div>`).join('')}</div></div>`).join('')}</section>`);
  function bindSchemes() {
    $$('#schips button').forEach(b => b.onclick = () => {
      $$('#schips button').forEach(x => x.classList.toggle('on', x === b));
      $$('[data-cat]').forEach(g => g.style.display = b.dataset.c === 'all' || g.dataset.cat === b.dataset.c ? '' : 'none');
    });
  }

  pages['/rti'] = () => page(t('माहितीचा अधिकार (RTI)', 'Right to Information (RTI)'), 'Right to Information Act, 2005', `
    <section class="block"><div class="table-wrap"><table><thead><tr><th>${t('क्रमांक', 'No.')}</th><th>${t('दस्तऐवजाचे नाव', 'Document')}</th><th>${t('कालावधी', 'Period')}</th><th>${t('प्राप्त अर्ज', 'Received')}</th><th>${t('निकाली', 'Disposed')}</th><th>${t('प्रलंबित', 'Pending')}</th></tr></thead>
    <tbody>${RTI.map((r, i) => `<tr><td>${i + 1}</td><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td><td>${r[4]}</td></tr>`).join('')}</tbody></table></div>
    <p class="notice" style="margin-top:18px">${t('माहितीच्या अधिकाराखाली अर्ज करण्यासाठी ग्रामपंचायत कार्यालयात जन माहिती अधिकाऱ्याशी संपर्क साधा.', 'To file an RTI application, contact the Public Information Officer at the Gram Panchayat office.')}</p></section>`);

  pages['/activity'] = () => page(t('उपक्रम', 'Initiatives'), t('ग्रामपंचायतीचे विकास उपक्रम व कार्यक्रम', 'Development works and events of the Gram Panchayat'), `
    <section class="block">${head(t('ग्रामपंचायत तर्फे राबवण्यात येणारे उपक्रम', 'Works by the Gram Panchayat'), t('विविध योजनांद्वारे गावात झालेली विकास कामे', 'Development works carried out through various schemes'))}${worksHtml(WORKS)}</section>
    <section class="block" style="padding-top:0">${head(t('कार्यक्रम', 'Events'))}<div class="grid" style="gap:22px">${ACTIVITIES.map(([img, tag, h, p, img2]) => `<div class="card" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:18px;align-items:center">
      <div class="grid" style="grid-template-columns:${img2 ? '1fr 1fr' : '1fr'};gap:10px"><img src="${A(img)}" alt="" loading="lazy" style="border-radius:10px;width:100%;aspect-ratio:4/3;object-fit:cover">${img2 ? `<img src="${A(img2)}" alt="" loading="lazy" style="border-radius:10px;width:100%;aspect-ratio:4/3;object-fit:cover">` : ''}</div>
      <div><span class="badge b-submitted">${tag}</span><h3 style="margin:8px 0">${h}</h3><p style="margin:0;color:#334155">${p}</p></div></div>`).join('')}</div></section>`);

  pages['/aboutus'] = () => {
    const pop = (name, total, m, f, rows, fam) => `<div class="card"><h3 style="margin-top:0;color:var(--navy)">${name} <small style="color:var(--muted);font-weight:400">— ${t('एकूण', 'Total')}: ${total}</small></h3>
      <div class="grid g3" style="gap:10px;margin-bottom:10px"><div class="stat"><b style="font-size:22px">${m}</b><span>${t('पुरुष', 'Male')}</span></div><div class="stat"><b style="font-size:22px">${f}</b><span>${t('स्त्री', 'Female')}</span></div><div class="stat"><b style="font-size:22px">${fam}</b><span>${t('कुटुंब संख्या', 'Households')}</span></div></div>
      <table style="min-width:0"><thead><tr><th></th><th>${t('एकूण', 'Total')}</th><th>${t('पुरुष / स्त्री', 'M / F')}</th></tr></thead><tbody>${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</tbody></table></div>`;
    return page(t('गावाविषयी', 'About the Village'), t('गंगावऱ्हे-सावरगाव · नाशिक तालुका · स्थापना ११ जून १९६६', 'Gangavarhe-Savargaon · Nashik Taluka · Established 11 June 1966'), `
      <section class="block"><h2 class="title">${t('लोकसंख्या माहिती (२०११)', 'Population (Census 2011)')}</h2><div class="grid g2">
        ${pop('गंगावऱ्हे', '१३८१', '७५०', '६३१', [['SC', '१६७', '८७ / ८०'], ['ST', '९५०', '५१४ / ४३६'], ['इतर', '२६४', '१४९ / ११५']], '२३२')}
        ${pop('सावरगाव', '७२२', '३८२', '३४०', [['SC', '१५', '०८ / ०७'], ['ST', '६९५', '३६८ / ३२७'], ['इतर', '१२', '०६ / ०६']], '११५')}</div></section>
      <section class="block" style="padding-top:0"><h2 class="title">${t('गावाची माहिती', 'About the Village')}</h2><div class="card" style="line-height:1.85">
        <p>गोदावरी नदी व गंगापूर धरणाच्या पश्चिमेस वसलेले गंगावऱ्हे व सावरगाव हि दोन्ही गाव पुनर्वसित असून प्राचीन वारसा असलेली आदिवासी बहुल गावे आहेत. हि दोन्ही गाव नाशिक तालुक्यातील असून नाशिकच्या पश्चिमेस नाशिक पासून गंगापूर मार्गे १७ कि.मी. अंतरावर आहे.</p>
        <p>गंगावऱ्हे हि ग्रामपंचायत गंगावऱ्हे व सावरगाव या दोन गावांची मिळून ग्रामपंचायत असून दि. ११/०६/१९६६ रोजी स्थापन झालेली आहे. ग्रुप ग्रामपंचायत गंगावऱ्हे-सावरगाव ग्रामपंचायत मध्ये ०३ वार्ड असून सदस्य संख्या १० आहे.</p>
        <p>गावाचा मुख्य व्यवसाय शेती व मासेमारी असून मुख्य पिक भात व बाजीपला आहे. गावामध्ये द्राक्षापासून वाईन तयार करण्यासाठी वाईनरी असून तेथे देश विदेशातील पर्यटक भेट देत असतात.</p>
        <p style="margin-bottom:0">गंगावऱ्हे व सावरगाव या गावांसाठी प्राथमिक आरोग्य केंद्र धोंडेगाव येथे ०४ कि.मी. व आरोग्य उपकेंद्र गोवर्धन येथे ०६ कि.मी. अंतरावर आहे.</p></div></section>
      <section class="block" style="padding-top:0"><h2 class="title">${t('स्मार्ट व्हिलेज — ५ मूलभूत आधारस्तंभ', 'Smart Village — 5 core pillars')}</h2>
        <div class="grid g3">${PILLARS.map(([i, h, p]) => `<div class="card"><div style="font-size:34px">${i}</div><h3 style="margin:6px 0">${h}</h3><p style="margin:0;color:var(--muted)">${p}</p></div>`).join('')}</div></section>`);
  };

  pages['/education'] = () => page(t('शिक्षण', 'Education'), t('गावातील शाळा व अंगणवाडी', 'Schools and anganwadis in the village'), `
      <section class="block"><div class="grid g3">
        ${[['gangavarhe-school1.webp', 'माध्यमिक शाळा', 'सर्वज्ञ माध्यमिक विद्यालय', [['शाळा', '०१'], ['शिक्षक', '०३'], ['विद्यार्थी', '१३३']]],
           ['gangavarhe-school2.webp', 'प्राथमिक शाळा', 'जिल्हा परिषद प्राथमिक शाळा', [['शाळा', '०२'], ['शिक्षक', '१२'], ['विद्यार्थी', '३३९']]],
           ['gangavarhe-anganwadi.webp', 'अंगणवाडी', 'एकात्मिक बाल विकास केंद्र', [['एकूण केंद्रे', '०२'], ['लाभार्थी', '१५४']]]]
          .map(([img, h, s, kv]) => `<div class="card pic"><img src="${A(img)}" alt="${h}" loading="lazy"><div class="body"><h3>${h}</h3><p>${s}</p><p style="margin-top:6px;color:var(--ink)">${kv.map(([k, v]) => `${k}: <b>${v}</b>`).join(' · ')}</p></div></div>`).join('')}
      </div></section>
      <section class="block" style="padding-top:0"><div class="grid g3">
        ${[['🏫', '०३', 'शाळा', 'Schools'], ['👩‍🏫', '१५', 'शिक्षक', 'Teachers'], ['🧒', '४७२', 'विद्यार्थी', 'Students']]
          .map(([i, n, m, e]) => `<div class="stat"><div class="stat-ic">${i}</div><b>${n}</b><span>${t(m, e)}</span></div>`).join('')}</div></section>`);

  // ---------- gallery ----------
  pages['/gallery'] = () => page(t('फोटो गॅलरी', 'Photo Gallery'), t('गावातील उपक्रम, विकास कामे व कार्यक्रम', 'Activities, development works and events in the village'), `
    <section class="block">${galleryHtml(GALLERY)}</section>`);

  // ---------- certificate info pages ----------
  function certInfo(type) {
    const c = CERTS[type];
    const process = type === 'marriage'
      ? ['ऑनलाइन अर्ज भरा व टोकन नंबर जतन करा', 'कागदपत्रांसह ग्रामपंचायत कार्यालयात उपस्थित रहा (वधू, वर व ३ साक्षीदार)', 'निबंधकाकडून पडताळणी व नोंदणी', 'QR कोडसह प्रमाणपत्र मिळवा — कोणीही QR स्कॅन करून पडताळणी करू शकतो']
      : ['ऑनलाइन अर्ज करा', 'कागदपत्रे कार्यालयात सादर करा', 'फी भरा', 'प्रमाणपत्र मिळवा'];
    return page(t(c.mr, c.en), t(`ग्रामपंचायत पोर्टलवरून ${c.mr} मिळवा`, `Get your ${c.en} from the Gram Panchayat`), `
      <section class="block"><div class="info">
        <div class="card">
          <p style="margin-top:0">${t(`${c.mr}साठी अर्ज सबमिट करा. अर्ज सबमिट केल्यानंतर तुम्हाला टोकन नंबर मिळेल तो जतन ठेवा — त्याद्वारे तुम्ही अर्जाची स्थिती तपासू शकता.`, `Submit an application for the ${c.en}. You will get a token number — keep it safe to track your application.`)}</p>
          <h3>${t('आवश्यक कागदपत्रे', 'Required Documents')}</h3><ul>${c.docs.map(d => `<li>${d}</li>`).join('')}</ul>
          <h3>${t('प्रक्रिया', 'Process')}</h3><ol>${process.map(d => `<li>${d}</li>`).join('')}</ol>
          ${type === 'marriage' ? `<p class="notice">${t('विवाह नोंदणी महाराष्ट्र विवाह मंडळाचे विनियमन आणि विवाह नोंदणी अधिनियम, १९९८ अंतर्गत केली जाते. विवाहाच्या वेळी वराचे वय किमान २१ व वधूचे किमान १८ वर्षे असणे आवश्यक आहे.', 'Marriages are registered under the Maharashtra Regulation of Marriage Bureaus and Registration of Marriages Act, 1998. The groom must be at least 21 and the bride at least 18 at the time of marriage.')}</p>` : ''}
        </div>
        <div class="card" style="align-self:start">
          <div style="font-size:42px">${c.icon}</div><h3 style="margin:4px 0">${t(c.mr, c.en)}</h3>
          <p>💰 ${t('शुल्क', 'Fee')}: <span class="fee">${c.fee}</span></p>
          <p>⏱️ ${t('कालावधी', 'Timeline')}: <b>${c.time}</b></p>
          <a class="btn primary" style="width:100%" href="/${type}-apply" data-link>${t('आत्ताच अर्ज करा', 'Apply Now')} →</a>
          <a class="btn" style="width:100%;margin-top:8px" href="/track" data-link>🔎 ${t('अर्ज स्थिती तपासा', 'Track Application')}</a>
          ${type === 'marriage' ? `<a class="btn" style="width:100%;margin-top:8px" href="/marriagecertificate" data-link>✅ ${t('प्रमाणपत्र पडताळणी', 'Verify a Certificate')}</a>` : ''}
        </div></div></section>`);
  }
  ['birth', 'death', 'residence', 'marriage'].forEach(ty => { pages[`/${ty}-certificate`] = () => certInfo(ty); });

  // ---------- application forms ----------
  function fieldHtml([k, label, req, type, opts, ph]) {
    if (k === 'h') return `<h3>${label}</h3>`;
    const full = type === 'textarea' || type === 'photo' ? ' class="full"' : '';
    const r = req ? ' required' : '';
    const l = `<label for="f_${k}">${esc(label)}${req ? ' <span class="req">*</span>' : ''}</label>`;
    let input;
    if (type === 'textarea') input = `<textarea id="f_${k}" name="${k}"${r} maxlength="1000"></textarea>`;
    else if (type === 'select') input = `<select id="f_${k}" name="${k}"${r}>${opts.map(o => `<option value="${esc(o)}">${esc(o || '—')}</option>`).join('')}</select>`;
    else if (type === 'date') input = `<input id="f_${k}" name="${k}" type="date"${r} max="${new Date().toISOString().slice(0, 10)}">`;
    else if (type === 'aadhaar') input = `<input id="f_${k}" name="${k}" inputmode="numeric" maxlength="14" placeholder="XXXX XXXX XXXX"${r}>`;
    else if (type === 'email') input = `<input id="f_${k}" name="${k}" type="email" maxlength="120"${r}>`;
    else if (type === 'photo') input = `<div class="photo"><img id="p_${k}" alt=""><input type="file" accept="image/*" data-photo="${k}" id="f_${k}"></div><div class="hint">${t('JPG/PNG, स्पष्ट चेहरा', 'JPG/PNG, clear face')}</div>`;
    else input = `<input id="f_${k}" name="${k}" maxlength="200"${r}${type === 'upper' ? ' data-upper' : ''}${ph ? ` placeholder="${esc(ph)}"` : ''}>`;
    return `<div${full}>${l}${input}</div>`;
  }
  function applyPage(type) {
    const c = CERTS[type];
    return page(t(`${c.mr} अर्ज`, `${c.en} Application`), t('Gram Panchayat Gangavarhe-Savargaon · ऑनलाइन अर्ज', 'Gangavarhe-Savargaon Gram Panchayat · Online application'), `
      <section class="block"><div class="card" id="applyBox" style="max-width:860px;margin:0 auto">
        <a href="/${type}-certificate" data-link>← ${t('माहितीकडे परत', 'Back to details')}</a>
        <form class="form" id="applyForm" novalidate style="margin-top:12px">
          ${c.fields.map(fieldHtml).join('')}
          <h3>${t('मोबाईल व ईमेल', 'Mobile & email')}</h3>
          <div><label for="f_mobile">${t('मोबाईल नंबर', 'Mobile number')} <span class="req">*</span></label><input id="f_mobile" name="mobile" inputmode="numeric" maxlength="10" required placeholder="10 अंकी / 10 digits"><div class="hint">${t('अर्जाची स्थिती तपासण्यासाठी हाच नंबर लागेल', 'You will need this number to track your application')}</div></div>
          <div><label for="f_email">${t('ईमेल (ऐच्छिक)', 'Email (optional)')}</label>
            <div class="otp-row"><input id="f_email" name="email" type="email" maxlength="120" autocomplete="email"><button class="btn" type="button" id="emailOtpBtn" hidden>${t('OTP पाठवा', 'Send OTP')}</button></div>
            <div class="otp-row" id="emailOtpBox" hidden><input id="f_emailOtp" inputmode="numeric" maxlength="6" placeholder="${t('६ अंकी OTP', '6-digit OTP')}" autocomplete="one-time-code"><button class="btn primary" type="button" id="emailOtpVerify">${t('पडताळा', 'Verify')}</button></div>
            <div class="hint" id="emailHint">${t('ईमेल दिल्यास अर्जाची स्थिती ईमेलवर कळवली जाईल व ईमेल OTP ने स्थिती पाहता येईल.', 'With an email you get status updates by email and can track using an email OTP.')}</div></div>
          <div class="full"><label style="font-weight:400;display:flex;gap:8px;align-items:flex-start"><input type="checkbox" id="agree" style="width:auto;margin-top:5px"> ${t('मी दिलेली माहिती खरी व अचूक आहे.', 'I confirm the information given is true and correct.')}</label></div>
          <div class="full err" id="applyErr"></div>
          <div class="full"><button class="btn primary" type="submit">${t('अर्ज सादर करा', 'Submit Application')}</button></div>
        </form></div></section>`);
  }
  ['birth', 'death', 'residence', 'marriage'].forEach(ty => { pages[`/${ty}-apply`] = () => applyPage(ty); });

  function readImage(file, maxW, maxH) {
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => { const img = new Image(); img.onload = () => {
        const s = Math.min(1, maxW / img.width, maxH / img.height);
        const cv = document.createElement('canvas'); cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
        const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(img, 0, 0, cv.width, cv.height);
        res(cv.toDataURL('image/jpeg', .85)); }; img.onerror = rej; img.src = fr.result; };
      fr.onerror = rej; fr.readAsDataURL(file);
    });
  }
  // Email + OTP on the application form. Returns a getter for the proof (null if not verified).
  function bindEmailOtp(f) {
    const email = $('#f_email', f), btn = $('#emailOtpBtn', f), box = $('#emailOtpBox', f), hint = $('#emailHint', f);
    const st = { enabled: false, proof: null, verifiedFor: '' };
    getConfig().then(c => { st.enabled = !!c.emailOtp; btn.hidden = !st.enabled; });
    email.addEventListener('input', () => {
      if (st.verifiedFor && email.value.trim().toLowerCase() !== st.verifiedFor) {
        st.proof = null; st.verifiedFor = ''; btn.hidden = !st.enabled; btn.disabled = false;
        hint.textContent = t('ईमेल बदलला — पुन्हा OTP ने पडताळा.', 'Email changed — verify again with an OTP.');
      }
    });
    btn.onclick = async () => {
      const e = email.value.trim();
      if (!/^\S+@\S+\.\S+$/.test(e)) { hint.textContent = t('वैध ईमेल टाका.', 'Enter a valid email.'); email.focus(); return; }
      btn.disabled = true;
      try {
        const r = await api('POST', '/api/public/otp', { purpose: 'apply', email: e });
        hint.textContent = r.message; box.hidden = false; $('#f_emailOtp', f).focus();
        let n = 60; const tick = setInterval(() => { btn.textContent = `${t('पुन्हा पाठवा', 'Resend')} (${--n})`; if (n <= 0) { clearInterval(tick); btn.disabled = false; btn.textContent = t('पुन्हा पाठवा', 'Resend'); } }, 1000);
      } catch (ex) { hint.textContent = ex.message; btn.disabled = false; }
    };
    $('#emailOtpVerify', f).onclick = async () => {
      try {
        const r = await api('POST', '/api/public/otp/verify', { purpose: 'apply', email: email.value.trim(), code: $('#f_emailOtp', f).value.trim() });
        st.proof = r.emailProof; st.verifiedFor = email.value.trim().toLowerCase();
        box.hidden = true; btn.hidden = true; hint.innerHTML = '✅ ' + esc(t('ईमेल पडताळला', 'Email verified'));
      } catch (ex) { hint.textContent = ex.message; }
    };
    return {
      check() { // error text, or '' when ok to submit
        if (!email.value.trim() || !st.enabled) return '';
        return st.proof ? '' : t('ईमेल OTP ने पडताळा किंवा ईमेल रिकामा ठेवा.', 'Verify your email with the OTP, or leave the email empty.');
      },
      proof: () => st.proof
    };
  }
  function bindApply(type) {
    const f = $('#applyForm'); if (!f) return;
    const otp = bindEmailOtp(f);
    const photos = {};
    $$('[data-upper]', f).forEach(i => i.addEventListener('input', () => { const p = i.selectionStart; i.value = i.value.toUpperCase(); try { i.setSelectionRange(p, p); } catch (e) {} }));
    $$('[data-photo]', f).forEach(i => i.addEventListener('change', async () => {
      if (!i.files[0]) return;
      try { photos[i.dataset.photo] = await readImage(i.files[0], 360, 440); $('#p_' + i.dataset.photo).src = photos[i.dataset.photo]; }
      catch (e) { toast(t('फोटो उघडता आला नाही', 'Could not read the photo')); }
    }));
    f.onsubmit = async e => {
      e.preventDefault();
      const err = $('#applyErr'); err.textContent = '';
      const d = Object.fromEntries(new FormData(f)); Object.assign(d, photos);
      const missing = $$('[required]', f).filter(el => !String(el.value).trim());
      if (missing.length) { err.textContent = t('कृपया * असलेली सर्व माहिती भरा.', 'Please fill all fields marked *.'); missing[0].focus(); return; }
      if (!/^[6-9]\d{9}$/.test(d.mobile)) { err.textContent = t('वैध १० अंकी मोबाईल नंबर टाका.', 'Enter a valid 10-digit mobile number.'); $('#f_mobile').focus(); return; }
      for (const k of ['aadhaar', 'hAadhaar', 'wAadhaar']) if (d[k] && d[k].replace(/\D/g, '').length !== 12) { err.textContent = t('आधार क्रमांक १२ अंकी असावा.', 'Aadhaar must be 12 digits.'); $('#f_' + k).focus(); return; }
      const emailErr = otp.check(); if (emailErr) { err.textContent = emailErr; $('#f_email').focus(); return; }
      if (!$('#agree').checked) { err.textContent = t('कृपया माहिती खरी असल्याची खात्री करा.', 'Please confirm the declaration.'); return; }
      const b = f.querySelector('button[type=submit]'); b.disabled = true; b.textContent = t('पाठवत आहे…', 'Submitting…');
      try {
        const r = await api('POST', '/api/public/applications', { type, data: d, emailProof: otp.proof() });
        const c = CERTS[type];
        $('#applyBox').innerHTML = `<div class="ok-box"><div class="tick">✅</div><h2 style="margin:6px 0">${t('अर्ज यशस्वीरीत्या सादर झाला', 'Application submitted')}</h2>
          <p>${t('तुमचा टोकन नंबर', 'Your token number')}:</p><div class="token">${esc(r.token)}</div>
          <p class="hint" style="font-size:14px">${t('हा टोकन नंबर व मोबाईल नंबर जतन ठेवा. त्याद्वारे तुम्ही अर्जाची स्थिती तपासू शकता.', 'Save this token and your mobile number — you need both to track the application.')}</p>
          ${type === 'marriage' ? `<p class="notice" style="text-align:left">${t('पुढील पायरी: मूळ कागदपत्रे, वधू-वर व ३ साक्षीदारांसह ग्रामपंचायत कार्यालयात भेट द्या आणि हा टोकन नंबर सांगा.', 'Next step: visit the Gram Panchayat office with original documents, the bride, groom and 3 witnesses, and quote this token.')}</p>` : ''}
          <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:14px">
            <button class="btn" id="copyTok">📋 ${t('कॉपी करा', 'Copy')}</button><button class="btn" onclick="window.print()">🖨️ ${t('प्रिंट', 'Print')}</button>
            <a class="btn primary" data-link href="/track?token=${encodeURIComponent(r.token)}">🔎 ${t('स्थिती तपासा', 'Track status')}</a></div>
          <p class="hint">${esc(t(c.mr, c.en))} · ${fmtDT(new Date().toISOString())}</p></div>`;
        $('#copyTok').onclick = () => navigator.clipboard && navigator.clipboard.writeText(r.token).then(() => toast(t('कॉपी झाले', 'Copied')));
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (ex) { err.textContent = ex.message; b.disabled = false; b.textContent = t('अर्ज सादर करा', 'Submit Application'); }
    };
  }

  // ---------- grievance ----------
  pages['/grievance'] = () => page(t('तक्रार नोंदणी पोर्टल', 'Grievance Portal'), t('आपली तक्रार सहज व जलद नोंदवा', 'Register your complaint quickly and easily'), `
    <section class="block"><div class="info">
      <div class="card" id="grvBox"><form class="form" id="grvForm" novalidate>
        <h3 style="margin-top:0">${t('तक्रार नोंदणी फॉर्म', 'Grievance Form')}</h3>
        <div><label>${t('पूर्ण नाव', 'Full name')} <span class="req">*</span></label><input name="name" required maxlength="120"></div>
        <div><label>${t('मोबाईल', 'Mobile')} <span class="req">*</span></label><input name="mobile" required inputmode="numeric" maxlength="10"></div>
        <div><label>${t('आधार क्रमांक', 'Aadhaar')}</label><input name="aadhaar" inputmode="numeric" maxlength="14"></div>
        <div><label>${t('ईमेल (ऐच्छिक)', 'Email (optional)')}</label><input name="email" type="email" maxlength="120"></div>
        <div class="full"><label>${t('विभाग निवडा', 'Department')} <span class="req">*</span></label><select name="department" required><option value="">—</option>${['पाणीपुरवठा', 'रस्ते', 'आरोग्य', 'शिक्षण', 'कृषी', 'महसूल', 'स्वच्छता', 'वीज', 'इतर'].map(s => `<option>${s}</option>`).join('')}</select></div>
        <div class="full"><label>${t('तक्रारीचा तपशील', 'Details')} <span class="req">*</span></label><textarea name="details" required maxlength="2000"></textarea></div>
        <div class="full err" id="grvErr"></div>
        <div class="full"><button class="btn primary" type="submit">${t('तक्रार सादर करा', 'Submit Grievance')}</button></div>
      </form></div>
      <div class="card" style="align-self:start"><h3 style="margin-top:0">${t('कार्यालय संपर्क', 'Office Contact')}</h3>
        <p>📍 Gangavarhe, Nashik - 422222</p><p>📞 <a href="tel:+917620068056">+91 76200 68056</a></p><p>✉️ <a href="mailto:nsk.gangavarhe@gmail.com">nsk.gangavarhe@gmail.com</a></p>
        <h3>${t('कार्यालय वेळ', 'Office Hours')}</h3><p style="margin:0">${t('सोमवार - शुक्रवार: ९:०० - ५:३०', 'Mon - Fri: 9:00 - 5:30')}<br>${t('शनिवार: ९:०० - २:००', 'Sat: 9:00 - 2:00')}<br>${t('रविवार: बंद', 'Sun: Closed')}</p>
        <h3>${t('तक्रार स्थिती', 'Resolution')}</h3><p style="margin:0">${t('प्रक्रियाधीन: ३ - ७ दिवस', 'Processing: 3 - 7 days')}</p>
        <a class="btn" style="margin-top:12px;width:100%" href="/track" data-link>🔎 ${t('तक्रार स्थिती तपासा', 'Track grievance')}</a></div>
    </div></section>`);
  function bindGrievance() {
    const f = $('#grvForm'); if (!f) return;
    f.onsubmit = async e => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(f)), err = $('#grvErr');
      if (!d.name.trim() || !d.department || !d.details.trim()) { err.textContent = t('कृपया * असलेली सर्व माहिती भरा.', 'Please fill all fields marked *.'); return; }
      if (!/^[6-9]\d{9}$/.test(d.mobile)) { err.textContent = t('वैध १० अंकी मोबाईल नंबर टाका.', 'Enter a valid 10-digit mobile number.'); return; }
      const b = f.querySelector('button'); b.disabled = true; err.textContent = '';
      try {
        const r = await api('POST', '/api/public/applications', { type: 'grievance', data: d });
        $('#grvBox').innerHTML = `<div class="ok-box"><div class="tick">✅</div><h2>${t('तक्रार नोंदवली', 'Grievance registered')}</h2><p>${t('तक्रार क्रमांक', 'Grievance number')}:</p><div class="token">${esc(r.token)}</div>
          <p class="hint" style="font-size:14px">${t('हा क्रमांक व मोबाईल नंबर जतन ठेवा.', 'Keep this number and your mobile number.')}</p><a class="btn primary" data-link href="/track?token=${encodeURIComponent(r.token)}">🔎 ${t('स्थिती तपासा', 'Track status')}</a></div>`;
      } catch (ex) { err.textContent = ex.message; b.disabled = false; }
    };
  }

  // ---------- track ----------
  const TYPE_NAMES = { marriage: ['विवाह नोंदणी', 'Marriage registration'], birth: ['जन्म प्रमाणपत्र', 'Birth certificate'], death: ['मृत्यू प्रमाणपत्र', 'Death certificate'],
    residence: ['रहिवासी प्रमाणपत्र', 'Residence certificate'], grievance: ['तक्रार', 'Grievance'], contact: ['संदेश', 'Message'] };
  const STATUS_NAMES = { submitted: ['सादर केला', 'Submitted'], in_review: ['तपासणी सुरू', 'In review'], approved: ['मंजूर', 'Approved'], completed: ['पूर्ण', 'Completed'], rejected: ['नाकारला', 'Rejected'] };
  const EVENT_NAMES = { submitted: ['अर्ज सादर केला', 'Application submitted'], status: ['स्थिती बदलली', 'Status updated'],
    created: ['प्रमाणपत्र तयार — मंजुरीसाठी पाठवले', 'Certificate prepared — sent for approval'], edited: ['प्रमाणपत्र दुरुस्त — पुन्हा मंजुरीसाठी', 'Certificate corrected — sent for approval again'],
    approved: ['✅ प्रमाणपत्र मंजूर', '✅ Certificate approved'], rejected: ['❌ नाकारले', '❌ Rejected'],
    cancelled: ['⛔ प्रमाणपत्र रद्द', '⛔ Certificate cancelled'], restored: ['♻️ प्रमाणपत्र पुन्हा वैध', '♻️ Certificate restored'] };
  pages['/track'] = () => page(t('अर्ज स्थिती तपासा', 'Track Application'), t('टोकन नंबर (Unique ID) व मोबाईल नंबर किंवा ईमेल OTP वापरा', 'Use your token (unique ID) with your mobile number or an email OTP'), `
    <section class="block"><div class="card" style="max-width:680px;margin:0 auto">
      <div class="tabs" id="trackTabs" hidden><button class="on" data-m="mobile">📱 ${t('मोबाईल नंबरने', 'With mobile')}</button><button data-m="email">✉️ ${t('ईमेल OTP ने', 'With email OTP')}</button></div>
      <form class="form" id="trackForm" novalidate>
        <div><label>${t('टोकन नंबर / Unique ID', 'Token number / Unique ID')}</label><input name="token" required placeholder="MR-2026-123456" style="text-transform:uppercase"></div>
        <div data-for="mobile"><label>${t('मोबाईल नंबर', 'Mobile number')}</label><input name="mobile" inputmode="numeric" maxlength="10"></div>
        <div data-for="email" hidden><label>${t('अर्जातील ईमेल', 'Email given in the application')}</label><div class="otp-row"><input name="email" type="email" maxlength="120"><button class="btn" type="button" id="trackOtpBtn">${t('OTP पाठवा', 'Send OTP')}</button></div></div>
        <div data-for="email" hidden><label>OTP</label><input name="otp" inputmode="numeric" maxlength="6" placeholder="${t('६ अंकी OTP', '6-digit OTP')}" autocomplete="one-time-code"></div>
        <div class="full hint" id="trackHint"></div>
        <div class="full err" id="trackErr"></div>
        <div class="full"><button class="btn primary" type="submit">🔎 ${t('स्थिती पहा', 'Check status')}</button></div>
      </form><div id="trackOut"></div></div></section>`);
  function showTrack(r) {
    const order = ['submitted', 'in_review', 'approved', 'completed'];
    const idx = r.status === 'rejected' ? -1 : order.indexOf(r.status);
    const cs = r.certificateStatus;
    const certNote = r.certificate
      ? `<p class="notice">🎉 ${t('तुमचे विवाह प्रमाणपत्र मंजूर झाले आहे. प्रमाणपत्र ID', 'Your marriage certificate has been approved. Certificate ID')}: <b>${esc(r.certificate.id)}</b> —
          <a data-link href="/marriagecertificate?id=${encodeURIComponent(r.certificate.id)}&code=${encodeURIComponent(r.certificate.code)}">${t('ऑनलाइन पडताळणी पहा', 'View online verification')}</a>. ${t('मूळ प्रत ग्रामपंचायत कार्यालयातून घ्या.', 'Collect the original from the Gram Panchayat office.')}</p>`
      : cs === 'pending' ? `<p class="notice">⏳ ${t('तुमचे प्रमाणपत्र तयार आहे व प्रशासकाच्या मंजुरीची वाट पाहत आहे.', 'Your certificate is prepared and awaiting the admin\'s approval.')}</p>`
      : cs === 'cancelled' ? `<p class="notice">⛔ ${t('हे प्रमाणपत्र रद्द केले आहे. कार्यालयाशी संपर्क साधा.', 'This certificate has been cancelled. Please contact the office.')}</p>` : '';
    $('#trackOut').innerHTML = `<hr style="border:0;border-top:1px solid var(--line);margin:18px 0">
      <div class="kv"><div>${t('टोकन', 'Token')}</div><div><b>${esc(r.token)}</b></div>
      <div>${t('प्रकार', 'Type')}</div><div>${esc(t(...(TYPE_NAMES[r.type] || [r.type])))}</div>
      <div>${t('सादर दिनांक', 'Submitted')}</div><div>${fmtDT(r.createdAt)}</div>
      <div>${t('स्थिती', 'Status')}</div><div><span class="badge b-${esc(r.status)}">${esc(t(...(STATUS_NAMES[r.status] || [r.status])))}</span></div>
      ${r.note ? `<div>${t('कार्यालयाची टीप', 'Office note')}</div><div>${esc(r.note)}</div>` : ''}</div>
      ${r.status === 'rejected' ? '' : `<div class="steps">${order.map((s, i) => `<div class="${i <= idx ? 'done' : ''}">${esc(t(...STATUS_NAMES[s]))}</div>`).join('')}</div>`}
      ${certNote}
      ${r.history && r.history.length ? `<h3 style="margin:18px 0 6px">${t('प्रगती इतिहास', 'Progress history')}</h3><ul class="tl">${r.history.map(e => `<li>
        <b>${esc(t(...(EVENT_NAMES[e.action] || [e.action, e.action])))}</b>${e.action === 'status' && STATUS_NAMES[e.status] ? ` — ${esc(t(...STATUS_NAMES[e.status]))}` : ''}
        ${e.note ? `<div>${esc(e.note)}</div>` : ''}<small>${fmtDT(e.at)}</small></li>`).join('')}</ul>` : ''}`;
  }
  function bindTrack(params) {
    const f = $('#trackForm'); if (!f) return;
    let mode = 'mobile';
    const setMode = m => { mode = m; $$('#trackTabs button').forEach(b => b.classList.toggle('on', b.dataset.m === m)); $$('[data-for]', f).forEach(d => { d.hidden = d.dataset.for !== m; }); $('#trackErr').textContent = ''; };
    getConfig().then(c => { if (c.emailOtp) $('#trackTabs').hidden = false; });
    $$('#trackTabs button').forEach(b => b.onclick = () => setMode(b.dataset.m));
    if (params.get('token')) f.token.value = params.get('token');
    $('#trackOtpBtn').onclick = async () => {
      const token = f.token.value.trim().toUpperCase(), email = f.email.value.trim(), err = $('#trackErr');
      err.textContent = '';
      if (!token || !/^\S+@\S+\.\S+$/.test(email)) { err.textContent = t('टोकन व ईमेल टाका.', 'Enter the token and email.'); return; }
      const b = $('#trackOtpBtn'); b.disabled = true;
      try {
        const r = await api('POST', '/api/public/otp', { purpose: 'track', token, email });
        $('#trackHint').textContent = r.message; f.otp.focus();
        let n = 60; const tick = setInterval(() => { b.textContent = `${t('पुन्हा पाठवा', 'Resend')} (${--n})`; if (n <= 0) { clearInterval(tick); b.disabled = false; b.textContent = t('पुन्हा पाठवा', 'Resend'); } }, 1000);
      } catch (ex) { err.textContent = ex.message; b.disabled = false; }
    };
    f.onsubmit = async e => {
      e.preventDefault();
      const token = f.token.value.trim().toUpperCase(), err = $('#trackErr');
      err.textContent = ''; $('#trackOut').innerHTML = '';
      try {
        if (mode === 'email') {
          const email = f.email.value.trim(), code = f.otp.value.trim();
          if (!token || !email || !/^\d{6}$/.test(code)) { err.textContent = t('टोकन, ईमेल व ६ अंकी OTP टाका.', 'Enter the token, email and the 6-digit OTP.'); return; }
          showTrack(await api('POST', '/api/public/otp/verify', { purpose: 'track', token, email, code }));
        } else {
          const mobile = f.mobile.value.trim();
          if (!token || !/^\d{10}$/.test(mobile)) { err.textContent = t('टोकन व १० अंकी मोबाईल नंबर टाका.', 'Enter the token and 10-digit mobile number.'); return; }
          showTrack(await api('GET', `/api/public/applications/${encodeURIComponent(token)}?mobile=${encodeURIComponent(mobile)}`));
        }
      } catch (ex) { err.textContent = ex.message; }
    };
    if (params.get('token') && f.mobile.value) f.requestSubmit();
  }

  // ---------- marriage certificate verification (QR target) ----------
  pages['/marriagecertificate'] = () => page(t('विवाह प्रमाणपत्र पडताळणी', 'Marriage Certificate Verification'),
    t('QR कोड स्कॅन करा किंवा प्रमाणपत्र ID व पडताळणी कोड टाका', 'Scan the QR code or enter the certificate ID and verification code'), `
    <section class="block"><div style="max-width:760px;margin:0 auto">
      <div id="verifyOut"></div>
      <div class="card noprint" id="verifyFormCard"><form class="form" id="verifyForm" novalidate>
        <div><label>${t('प्रमाणपत्र ID', 'Certificate ID')}</label><input name="id" required placeholder="GVS-MC-2026-00001" style="text-transform:uppercase"></div>
        <div><label>${t('पडताळणी कोड', 'Verification code')}</label><input name="code" required placeholder="ABCD2345" maxlength="12" style="text-transform:uppercase"></div>
        <div class="full hint">${t('ID व कोड प्रमाणपत्रावर QR कोडखाली छापलेले आहेत.', 'The ID and code are printed under the QR code on the certificate.')}</div>
        <div class="full err" id="verifyErr"></div>
        <div class="full"><button class="btn primary" type="submit">✅ ${t('पडताळणी करा', 'Verify')}</button></div>
      </form></div></div></section>`);
  function bindVerify(params) {
    const f = $('#verifyForm'); if (!f) return;
    const run = async (id, code) => {
      const out = $('#verifyOut'), err = $('#verifyErr'); err.textContent = '';
      out.innerHTML = `<div class="card" style="text-align:center">${t('तपासत आहे…', 'Checking…')}</div>`;
      try {
        const r = await api('GET', `/api/public/verify?id=${encodeURIComponent(id)}&code=${encodeURIComponent(code)}`);
        if (r.status === 'pending' || r.status === 'rejected') {
          out.innerHTML = `<div class="card verify-bad" style="margin-bottom:18px;${r.status === 'pending' ? 'border-color:#d97706;background:#fffbeb' : ''}"><div class="vhead"><span class="big">${r.status === 'pending' ? '⏳' : '❌'}</span><div>
            <h2 style="margin:0;color:${r.status === 'pending' ? '#b45309' : 'var(--red)'}">${r.status === 'pending' ? t('हे प्रमाणपत्र अजून मंजूर नाही', 'This certificate is not approved yet') : t('हे प्रमाणपत्र नाकारले आहे', 'This certificate was rejected')}</h2>
            <div class="hint" style="font-size:14px">${esc(r.publicId)} — ${t('हे प्रमाणपत्र सध्या वैध नाही. कृपया ग्रामपंचायत कार्यालयाशी संपर्क साधा.', 'It is not valid at present. Please contact the Gram Panchayat office.')}</div></div></div></div>`;
          return;
        }
        const ok = r.status === 'valid';
        const gp = [r.gpVillageMr && 'ग्रामपंचायत ' + r.gpVillageMr, r.gpTalukaMr && 'ता. ' + r.gpTalukaMr, r.gpDistrictMr && 'जि. ' + r.gpDistrictMr].filter(Boolean).join(', ');
        out.innerHTML = `<div class="card ${ok ? 'verify-ok' : 'verify-bad'}" style="margin-bottom:18px">
          <div class="vhead"><span class="big">${ok ? '✅' : '⛔'}</span><div><h2 style="margin:0;color:${ok ? 'var(--green-d)' : 'var(--red)'}">${ok ? t('प्रमाणपत्र वैध आहे', 'Certificate is genuine') : t('हे प्रमाणपत्र रद्द केले आहे', 'This certificate has been cancelled')}</h2>
            <div class="hint" style="font-size:14px">${ok ? t(`हे प्रमाणपत्र ग्रामपंचायत ${esc(r.gpVillageMr || 'कार्यालयाच्या')} च्या विवाह नोंदवहीत नोंदलेले आहे.`, `This certificate is recorded in the marriage register of ${esc(r.gpVillageEn || 'the')} Gram Panchayat.`) : t('कृपया ग्रामपंचायत कार्यालयाशी संपर्क साधा.', 'Please contact the Gram Panchayat office.')}</div></div></div>
          <div class="kv">
            <div>${t('प्रमाणपत्र ID', 'Certificate ID')}</div><div><b>${esc(r.publicId)}</b></div>
            <div>${t('प्रमाणपत्र क्र.', 'Certificate No.')}</div><div>${esc(r.certNo)}</div>
            <div>${t('पतीचे नाव', 'Husband')}</div><div><b>${esc(r.hNameMr)}</b><br>${esc(r.hNameEn)}${r.hAadhaar ? `<br><span class="hint">Aadhaar: ${esc(r.hAadhaar)}</span>` : ''}</div>
            <div>${t('पत्नीचे नाव', 'Wife')}</div><div><b>${esc(r.wNameMr)}</b><br>${esc(r.wNameEn)}${r.wAadhaar ? `<br><span class="hint">Aadhaar: ${esc(r.wAadhaar)}</span>` : ''}</div>
            <div>${t('विवाह दिनांक', 'Date of marriage')}</div><div>${fmtDate(r.marDate)}</div>
            ${r.marPlaceMr || r.marPlaceEn ? `<div>${t('विवाह स्थळ', 'Place of marriage')}</div><div>${esc(r.marPlaceMr)}${r.marPlaceEn ? '<br>' + esc(r.marPlaceEn) : ''}</div>` : ''}
            <div>${t('नोंदणी दिनांक', 'Registered on')}</div><div>${fmtDate(r.regDate)}</div>
            <div>${t('खंड / अनुक्रमांक', 'Volume / Serial')}</div><div>${esc(r.volume || '-')} / ${esc(r.serial || '-')}</div>
            <div>${t('नोंदणी कार्यालय', 'Registering office')}</div><div>${esc(gp)}</div>
            ${r.approvedAt ? `<div>${t('मंजुरी दिनांक', 'Approved on')}</div><div>${fmtDT(r.approvedAt)}</div>` : ''}
          </div>
          <p class="hint" style="margin-bottom:0">${t('पडताळणी वेळ', 'Verified at')}: ${fmtDT(new Date().toISOString())}</p></div>`;
        $('#verifyFormCard').style.display = 'none';
        out.insertAdjacentHTML('beforeend', `<div class="noprint" style="text-align:center"><button class="btn" onclick="window.print()">🖨️ ${t('प्रिंट', 'Print')}</button> <a class="btn" data-link href="/marriagecertificate">${t('दुसरे प्रमाणपत्र तपासा', 'Check another')}</a></div>`);
      } catch (ex) { out.innerHTML = `<div class="card verify-bad" style="margin-bottom:18px"><div class="vhead"><span class="big">❌</span><div><h2 style="margin:0;color:var(--red)">${t('प्रमाणपत्र सापडले नाही', 'Certificate not found')}</h2><div class="hint" style="font-size:14px">${esc(ex.message)}</div></div></div></div>`; }
    };
    f.onsubmit = e => { e.preventDefault(); const id = f.id.value.trim(), code = f.code.value.trim(); if (!id || !code) { $('#verifyErr').textContent = t('ID व कोड दोन्ही टाका.', 'Enter both the ID and the code.'); return; } run(id, code); };
    if (params.get('id') && params.get('code')) { f.id.value = params.get('id'); f.code.value = params.get('code'); run(params.get('id'), params.get('code')); }
  }

  pages['/404'] = () => page(t('पान सापडले नाही', 'Page not found'), '', `<section class="block" style="text-align:center"><p>${t('हे पान अस्तित्वात नाही.', 'This page does not exist.')}</p><a class="btn primary" href="/" data-link>${t('मुख्यपृष्ठ', 'Home')}</a></section>`);

  // ======================= ROUTER =======================
  const ALIASES = { '/home': '/' };
  const BINDERS = {
    '/contact': bindContact, '/admin-committee': bindCommittee, '/citizen-portal': bindCsc, '/schemes': bindSchemes,
    '/grievance': bindGrievance, '/track': bindTrack, '/marriagecertificate': bindVerify
  };
  const TITLES = { '/marriagecertificate': 'विवाह प्रमाणपत्र पडताळणी | Marriage Certificate Verification' };

  // Navigation tabs + footer links, rebuilt on language change.
  function drawNav() {
    $('#navMenu').innerHTML = TABS.map(([h, m, e]) => `<li><a href="${h}" data-link>${esc(t(m, e))}</a></li>`).join('');
    $('#footLinks').innerHTML = [...TABS, ['/contact', 'संपर्क', 'Contact']].map(([h, m, e]) => `<li><a href="${h}" data-link>${esc(t(m, e))}</a></li>`).join('');
  }
  function closeMenu() { $('#navMenu').classList.remove('open'); $('#navToggle').setAttribute('aria-expanded', 'false'); }
  $('#navToggle').onclick = () => { const o = $('#navMenu').classList.toggle('open'); $('#navToggle').setAttribute('aria-expanded', String(o)); };

  // Home slider
  let slideTimer = null;
  function bindHome() {
    const slides = $$('.hero-slides .slide'), dots = $$('.hero-dots button');
    if (!slides.length) return;
    let i = 0;
    const show = n => { i = (n + slides.length) % slides.length; slides.forEach((s, k) => s.classList.toggle('active', k === i)); dots.forEach((d, k) => d.classList.toggle('active', k === i)); };
    const start = () => { clearInterval(slideTimer); slideTimer = setInterval(() => show(i + 1), 5000); };
    dots.forEach((d, k) => d.onclick = () => { show(k); start(); });
    start();
  }

  // Gallery lightbox (works on any page that has .gallery buttons)
  let lbList = [], lbI = 0;
  const lb = $('#lightbox');
  function lbShow(n) {
    lbI = (n + lbList.length) % lbList.length;
    const b = lbList[lbI], img = b.querySelector('img');
    lb.querySelector('img').src = img.src; lb.querySelector('img').alt = img.alt;
    lb.querySelector('figcaption').textContent = img.alt;
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('.gallery button'); if (!b) return;
    lbList = $$('.gallery button'); lb.hidden = false; lbShow(lbList.indexOf(b)); lb.querySelector('.lb-close').focus();
  });
  lb.querySelector('.lb-close').onclick = () => { lb.hidden = true; };
  lb.querySelector('.lb-prev').onclick = () => lbShow(lbI - 1);
  lb.querySelector('.lb-next').onclick = () => lbShow(lbI + 1);
  lb.addEventListener('click', e => { if (e.target === lb) lb.hidden = true; });
  document.addEventListener('keydown', e => {
    if (lb.hidden) return;
    if (e.key === 'Escape') lb.hidden = true; else if (e.key === 'ArrowLeft') lbShow(lbI - 1); else if (e.key === 'ArrowRight') lbShow(lbI + 1);
  });

  // Back to top
  const toTop = $('#toTop');
  window.addEventListener('scroll', () => toTop.classList.toggle('show', window.scrollY > 500), { passive: true });
  toTop.onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });

  function render() {
    let p = location.pathname.replace(/\/+$/, '') || '/';
    p = ALIASES[p] || p;
    curPath = p;
    clearInterval(slideTimer);
    const fn = pages[p] || pages['/404'];
    $('#app').innerHTML = fn();
    const params = new URLSearchParams(location.search);
    const m = p.match(/^\/(birth|death|residence|marriage)-apply$/);
    if (m) bindApply(m[1]);
    if (p === '/') bindHome();
    if (BINDERS[p]) BINDERS[p](params);
    const tab = TABS.find(x => x[0] === tabOf(p));
    document.title = TITLES[p] || (tab && tab[0] !== '/' ? t(tab[1], tab[2]) + ' | ' : '') + 'ग्रामपंचायत गंगावऱ्हे-सावरगाव | Gangavarhe-Savargaon Gram Panchayat';
    const active = tabOf(p);
    $$('#navMenu a').forEach(a => { const on = a.getAttribute('href') === active; a.classList.toggle('active', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    $('#navCta').classList.toggle('current', p === '/contact');
    closeMenu(); lb.hidden = true;
  }
  function applyLang() {
    document.documentElement.lang = lang === 'en' ? 'en' : 'mr';
    $$('[data-t]').forEach(el => { const [mr, en] = el.dataset.t.split('|'); el.textContent = lang === 'en' ? en : mr; });
    $$('[data-lang]').forEach(b => b.classList.toggle('active', b.dataset.lang === lang));
    drawNav();
  }
  document.addEventListener('click', e => {
    const a = e.target.closest('a[data-link]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || a.target === '_blank') return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin) return;
    e.preventDefault();
    if (url.pathname + url.search !== location.pathname + location.search) history.pushState({}, '', url.pathname + url.search + url.hash);
    render(); window.scrollTo(0, 0);
  });
  window.addEventListener('popstate', render);
  $$('[data-lang]').forEach(b => b.onclick = () => { lang = b.dataset.lang; store.set('lang', lang); applyLang(); render(); });
  $('#yr').textContent = new Date().getFullYear();
  applyLang(); render();
})();
