function todayIsoIST() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function formatReadableDate(iso) {
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function capitalizeSentence(text) {
  const s = String(text || "").trim();
  if (!s) return "";
  const capped = s.charAt(0).toUpperCase() + s.slice(1);
  return /[.!?।]$/.test(capped) ? capped : `${capped}.`;
}

function formatDetailsBlock(details, fallback) {
  const raw = String(details || "").trim();
  if (!raw) return fallback;
  const parts = raw
    .split(/\n+|;+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length > 1) {
    return parts.map((p) => `- ${capitalizeSentence(p)}`).join("\n");
  }
  return capitalizeSentence(parts[0]);
}

function buildEnglishMessage({ schoolName, contentType, audience, tone, details, date, signature }) {
  const niceDate = formatReadableDate(date);
  const body = formatDetailsBlock(details, "Further details will be shared shortly.");
  const greeting =
    tone === "Urgent"
      ? `**Urgent Notice for ${audience}**`
      : tone === "Warm"
        ? `Dear ${audience},`
        : `Dear ${audience},`;

  switch (contentType) {
    case "Holiday Notice": {
      const opening =
        tone === "Warm"
          ? `We are pleased to inform you about an upcoming school holiday.`
          : tone === "Urgent"
            ? `Please note an important update regarding the school holiday schedule.`
            : `This is to inform you that the school will observe a holiday as detailed below.`;
      const wish =
        tone === "Urgent"
          ? `Kindly plan schedules accordingly. Regular classes will resume as scheduled.`
          : `Regular classes will resume as scheduled after the break. We wish you and your family a safe and pleasant holiday!`;
      return [
        `### ${schoolName} — Holiday Notice`,
        `*${niceDate}*`,
        "",
        greeting,
        "",
        opening,
        "",
        body,
        "",
        wish,
        "",
        `Regards,  \n**${signature}**, ${schoolName}`,
      ].join("\n");
    }

    case "PTM Message": {
      const opening =
        tone === "Urgent"
          ? `Your attendance at the upcoming **Parent-Teacher Meeting (PTM)** is strongly requested to discuss your child's progress.`
          : `You are warmly invited to attend our upcoming **Parent-Teacher Meeting (PTM)** to review your child's academic progress and well-being.`;
      return [
        `### ${schoolName} — PTM Invitation`,
        "",
        greeting,
        "",
        opening,
        "",
        body,
        "",
        `We look forward to meeting you. Please inform the class teacher in advance if you are unable to attend.`,
        "",
        `Warm regards,  \n**${signature}**, ${schoolName}`,
      ].join("\n");
    }

    case "Fee Reminder": {
      const opening =
        tone === "Urgent"
          ? `This is an **urgent reminder** regarding pending school fees.`
          : tone === "Warm"
            ? `This is a friendly reminder regarding the upcoming school fee payment.`
            : `This is a gentle reminder regarding the pending school fee installment.`;
      return [
        `### ${schoolName} — Fee Reminder`,
        "",
        greeting,
        "",
        opening,
        "",
        body,
        "",
        `*If payment has already been completed, please ignore this message and retain your receipt.*`,
        "",
        `Thank you,  \n**Accounts Office**, ${schoolName}`,
      ].join("\n");
    }

    case "Examination Notice": {
      const opening =
        tone === "Urgent"
          ? `Please note the following **urgent update** regarding the upcoming examinations.`
          : `Please take note of the upcoming examination schedule and instructions below.`;
      return [
        `### ${schoolName} — Examination Notice`,
        `*${niceDate}*`,
        "",
        greeting,
        "",
        opening,
        "",
        body,
        "",
        `Students are advised to arrive on time, carry required stationery, and revise thoroughly. Wishing all students the very best!`,
        "",
        `Regards,  \n**${signature}**, ${schoolName}`,
      ].join("\n");
    }

    case "Event Announcement": {
      const opening =
        tone === "Warm"
          ? `We are excited to invite our ${audience} to an upcoming school event!`
          : tone === "Urgent"
            ? `Please note the updated details for our upcoming school event.`
            : `We are pleased to announce an upcoming school event for our ${audience}.`;
      return [
        `### ${schoolName} — Event Announcement`,
        "",
        greeting,
        "",
        opening,
        "",
        body,
        "",
        `We look forward to your enthusiastic participation and support.`,
        "",
        `Warm regards,  \n**${signature}**, ${schoolName}`,
      ].join("\n");
    }

    case "Admission Advertisement": {
      const opening =
        tone === "Urgent"
          ? `**Limited seats left!** Admissions are closing soon at **${schoolName}**.`
          : `**Admissions Open at ${schoolName}!** Give your child a strong foundation in a supportive and engaging learning environment.`;
      return [
        `### Admissions Open — ${schoolName}`,
        "",
        opening,
        "",
        body,
        "",
        `Visit our admissions office or apply online today to schedule a campus tour and reserve your child's seat.`,
        "",
        `**${signature}** | ${schoolName}`,
      ].join("\n");
    }

    case "Parent Announcement": {
      const opening =
        tone === "Urgent"
          ? `Please read the following urgent update carefully.`
          : `We would like to share the following update with you.`;
      return [
        `### ${schoolName} — Update for ${audience}`,
        "",
        greeting,
        "",
        opening,
        "",
        body,
        "",
        `For any questions, please reach out to the school office during working hours.`,
        "",
        `Regards,  \n**${signature}**, ${schoolName}`,
      ].join("\n");
    }

    default: {
      // School Circular
      const opening =
        tone === "Urgent"
          ? `Please treat this circular as urgent and take note of the following information.`
          : `This is to bring the following update to the attention of all ${audience}.`;
      return [
        `### ${schoolName} — School Circular`,
        `*${niceDate}*`,
        "",
        greeting,
        "",
        opening,
        "",
        body,
        "",
        `We appreciate your cooperation. Please contact the school office for any clarification.`,
        "",
        `Regards,  \n**${signature}**, ${schoolName}`,
      ].join("\n");
    }
  }
}

function buildHindiMessage({ schoolName, contentType, audience, tone, details, date, signature }) {
  const titleMap = {
    "School Circular": "विद्यालय परिपत्र",
    "Holiday Notice": "अवकाश सूचना",
    "Examination Notice": "परीक्षा सूचना",
    "Parent Announcement": "अभिभावक सूचना",
    "Fee Reminder": "शुल्क अनुस्मारक",
    "Admission Advertisement": "प्रवेश प्रारंभ",
    "Event Announcement": "कार्यक्रम सूचना",
    "PTM Message": "अभिभावक-शिक्षक बैठक (PTM)",
  };
  const title = titleMap[contentType] || "विद्यालय सूचना";
  const body = formatDetailsBlock(details, "आगे का विवरण शीघ्र साझा किया जाएगा।");
  const intro =
    tone === "Urgent"
      ? `समस्त ${audience} को अत्यावश्यक रूप से सूचित किया जाता है:`
      : tone === "Warm"
        ? `प्रिय ${audience}, आशा है आप सभी स्वस्थ और प्रसन्न होंगे।`
        : `प्रिय ${audience},`;
  const closing =
    contentType === "Fee Reminder"
      ? `*यदि शुल्क पहले ही जमा किया जा चुका है, तो कृपया इस संदेश को अनदेखा करें।*`
      : contentType === "Holiday Notice"
        ? `अवकाश के बाद नियमित कक्षाएं पूर्व निर्धारित समय पर पुनः प्रारंभ होंगी। आप सभी को शुभकामनाएं!`
        : `आपके सहयोग के लिए धन्यवाद। किसी भी जानकारी के लिए विद्यालय कार्यालय से संपर्क करें।`;

  return [
    `### ${schoolName} — ${title}`,
    `*दिनांक: ${formatReadableDate(date)}*`,
    "",
    intro,
    "",
    body,
    "",
    closing,
    "",
    `सादर,  \n**${signature}**, ${schoolName}`,
  ].join("\n");
}

export function buildSchoolContentDraft({
  schoolName = "School",
  contentType = "School Circular",
  audience = "Parents",
  language = "English",
  tone = "Formal",
  details = "",
  date = "",
  signature = "Principal",
} = {}) {
  const cleanSchool = String(schoolName || "School").trim() || "School";
  const cleanType = String(contentType || "School Circular").trim();
  const cleanAudience = String(audience || "Parents").trim();
  const cleanTone = ["Formal", "Warm", "Urgent"].includes(tone) ? tone : "Formal";
  const cleanDate = String(date || "").trim() || todayIsoIST();
  const cleanSignature = String(signature || "Principal").trim() || "Principal";
  const lang = String(language || "English").trim();

  if (lang === "Hindi") {
    return buildHindiMessage({
      schoolName: cleanSchool,
      contentType: cleanType,
      audience: cleanAudience,
      tone: cleanTone,
      details,
      date: cleanDate,
      signature: cleanSignature,
    });
  }

  if (lang.toLowerCase().includes("bilingual")) {
    return [
      buildEnglishMessage({
        schoolName: cleanSchool,
        contentType: cleanType,
        audience: cleanAudience,
        tone: cleanTone,
        details,
        date: cleanDate,
        signature: cleanSignature,
      }),
      "",
      "---",
      "",
      buildHindiMessage({
        schoolName: cleanSchool,
        contentType: cleanType,
        audience: cleanAudience,
        tone: cleanTone,
        details,
        date: cleanDate,
        signature: cleanSignature,
      }),
    ].join("\n");
  }

  return buildEnglishMessage({
    schoolName: cleanSchool,
    contentType: cleanType,
    audience: cleanAudience,
    tone: cleanTone,
    details,
    date: cleanDate,
    signature: cleanSignature,
  });
}
