const FALLBACK_URL = "/data/content.json";

const escapeHtml = (value = "") => String(value)
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&#039;");

async function loadContent() {
  const api = window.ALLCOLOGY_CONFIG && window.ALLCOLOGY_CONFIG.contentApiUrl;
  const source = api ? `${api}?action=published` : FALLBACK_URL;
  const response = await fetch(source);
  if (!response.ok) throw new Error("Content could not be loaded.");
  return response.json();
}

function projectCard(project, index = 0) {
  return `<article class="project-card">
    <img src="${escapeHtml(project.image)}" alt="${escapeHtml(project.imageAlt)}" width="720" height="540" loading="lazy">
    <div class="project-card-body">
      <div class="project-meta"><span class="project-number">${String(index + 1).padStart(2, "0")}</span><span>${escapeHtml(project.status)}</span></div>
      <h3>${escapeHtml(project.title)}</h3>
      <p>${escapeHtml(project.summary)}</p>
      <a href="${escapeHtml(project.link)}">Read project</a>
    </div>
  </article>`;
}

function publicationItem(p) {
  return `<article class="publication-item" data-year="${p.year}">
    <h3>${escapeHtml(p.title)}</h3>
    <p>${escapeHtml(p.authors)}. ${escapeHtml(p.year)}. <a href="${escapeHtml(p.url)}" target="_blank" rel="noopener">${escapeHtml(p.journal)}</a></p>
  </article>`;
}

function personCard(person) {
  const initials = person.name.split(" ").map(part => part[0]).slice(0, 2).join("");
  const photo = person.image
    ? `<img class="person-photo" src="${escapeHtml(person.image)}" alt="Portrait of ${escapeHtml(person.name)}" width="96" height="96" loading="lazy">`
    : `<div class="person-initials" aria-hidden="true">${escapeHtml(initials)}</div>`;
  return `<article class="person">${photo}<div><h2>${escapeHtml(person.name)}</h2><p class="person-role">${escapeHtml(person.role)}</p><p>${escapeHtml(person.institution)}</p><p>${escapeHtml(person.bio)}</p></div></article>`;
}

function talkCard(talk) {
  return `<article class="talk"><span class="talk-year">${escapeHtml(talk.year)}</span><h2>${escapeHtml(talk.title)}</h2><p>${escapeHtml(talk.event)}<br>${escapeHtml(talk.location)}</p></article>`;
}

function renderHome(data) {
  const projects = document.querySelector("#featured-projects");
  const papers = document.querySelector("#recent-publications");
  if (projects) projects.innerHTML = data.projects.slice(0, 3).map(projectCard).join("");
  if (papers) papers.innerHTML = data.publications.slice(0, 3).map(publicationItem).join("");
  const latestYear = document.querySelector("#latest-publication-year");
  if (latestYear && data.publications.length) {
    latestYear.textContent = `Peer-reviewed research / ${Math.max(...data.publications.map(p => Number(p.year)))}`;
  }
}

function renderResearch(data) {
  const target = document.querySelector("#research-list");
  if (!target) return;
  target.innerHTML = data.projects.map(project => `<article class="research-entry" id="${escapeHtml(project.slug)}"><div class="research-image"><img src="${escapeHtml(project.image)}" alt="${escapeHtml(project.imageAlt)}"></div><div><h2>${escapeHtml(project.title)}</h2><p>${escapeHtml(project.summary)}</p><a class="text-link" href="${escapeHtml(project.link)}">Read full project</a></div></article>`).join("");
}

function renderProjectDetail(data) {
  const target = document.querySelector("[data-project-detail]");
  if (!target) return;
  const slug = target.dataset.projectDetail;
  const project = data.projects.find(item => item.slug === slug);
  if (!project) {
    target.innerHTML = `<p class="data-error">This research project could not be found.</p>`;
    return;
  }

  document.title = `${project.title} | Travis M. Thomas`;
  const detailParagraphs = project.details || [project.body1, project.body2, project.body3].filter(Boolean);
  const projectGallery = project.gallery || [
    project.image ? { image: project.image, alt: project.imageAlt } : null,
    project.image2 ? { image: project.image2, alt: project.image2Alt } : null,
    project.image3 ? { image: project.image3, alt: project.image3Alt } : null
  ].filter(Boolean);
  const projectResources = project.resources || [
    project.resource1Url ? { label: project.resource1Label || "Project resource", url: project.resource1Url } : null,
    project.resource2Url ? { label: project.resource2Label || "Project resource", url: project.resource2Url } : null
  ].filter(Boolean);
  const paragraphs = (detailParagraphs.length ? detailParagraphs : [project.summary])
    .map(paragraph => `<p>${escapeHtml(paragraph)}</p>`)
    .join("");
  const gallery = projectGallery
    .map(item => `<figure><img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.alt)}"></figure>`)
    .join("");
  const resources = projectResources
    .map(item => `<a class="button secondary" href="${escapeHtml(item.url)}" target="_blank" rel="noopener">${escapeHtml(item.label)}</a>`)
    .join("");

  target.innerHTML = `
    <header class="project-detail-head">
      <a class="back-link" href="/research/">Back to research</a>
      <p class="project-status">${escapeHtml(project.status)}</p>
      <h1>${escapeHtml(project.title)}</h1>
      <p class="project-lede">${escapeHtml(project.summary)}</p>
    </header>
    <figure class="project-detail-hero"><img src="${escapeHtml(project.image)}" alt="${escapeHtml(project.imageAlt)}"></figure>
    <div class="project-story">${paragraphs}${resources ? `<div class="resource-links">${resources}</div>` : ""}</div>
    ${gallery ? `<div class="project-gallery">${gallery}</div>` : ""}`;
}

function renderPublications(data) {
  const target = document.querySelector("#publication-results");
  const search = document.querySelector("#publication-search");
  const year = document.querySelector("#publication-year");
  if (!target || !search || !year) return;
  const years = [...new Set(data.publications.map(item => item.year))].sort((a, b) => b - a);
  year.innerHTML += years.map(value => `<option value="${value}">${value}</option>`).join("");
  const update = () => {
    const query = search.value.trim().toLowerCase();
    const selectedYear = year.value;
    const matches = data.publications.filter(p => (!selectedYear || String(p.year) === selectedYear) && (!query || `${p.title} ${p.authors} ${p.journal}`.toLowerCase().includes(query)));
    target.innerHTML = matches.length ? matches.map(publicationItem).join("") : `<p class="empty-state">No publications match those filters.</p>`;
  };
  search.addEventListener("input", update);
  year.addEventListener("change", update);
  update();
}

function renderCollection(data, selector, key, renderer) {
  const target = document.querySelector(selector);
  if (target) target.innerHTML = data[key].map(renderer).join("");
}

async function init() {
  try {
    const data = await loadContent();
    renderHome(data);
    renderResearch(data);
    renderProjectDetail(data);
    renderPublications(data);
    renderCollection(data, "#team-grid", "team", personCard);
    renderCollection(data, "#talks", "presentations", talkCard);
  } catch (error) {
    document.querySelectorAll("[data-content-region]").forEach(region => {
      region.innerHTML = `<p class="data-error">The research content is temporarily unavailable. Please refresh the page.</p>`;
    });
  }
}

init();
