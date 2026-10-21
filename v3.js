document.querySelectorAll("[data-tabs]").forEach(group => {
  const tabs = [...group.querySelectorAll("[data-tab]")];

  const selectTab = button => {
    tabs.forEach(tab => {
      const selected = tab === button;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    group.querySelectorAll("[data-panel]").forEach(panel => {
      panel.hidden = panel.id !== button.getAttribute("aria-controls");
    });
  };

  tabs.forEach((button, index) => {
    button.addEventListener("click", () => selectTab(button));
    button.addEventListener("keydown", event => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      const direction = event.key === 'ArrowRight' ? 1 : -1;
      const next = tabs[(index + direction + tabs.length) % tabs.length];
      selectTab(next);
      next.focus();
    });
  });
});

const publicationsRoot = document.querySelector("[data-publications]");
if (publicationsRoot) {
  const list = document.querySelector("#publication-list");
  const search = document.querySelector("#publication-search");
  const year = document.querySelector("#publication-year");
  const summary = document.querySelector("#publication-summary");
  let publications = [];

  const renderPublications = () => {
    const query = search.value.trim().toLowerCase();
    const selectedYear = year.value;
    const filtered = publications.filter(item => {
      const matchesQuery = !query || `${item.title} ${item.citation}`.toLowerCase().includes(query);
      return matchesQuery && (!selectedYear || String(item.year) === selectedYear);
    });

    list.replaceChildren();
    summary.textContent = `Showing ${filtered.length} of ${publications.length} publications`;

    if (!filtered.length) {
      const empty = document.createElement("p");
      empty.className = "publication-empty";
      empty.textContent = "No publications match those filters.";
      list.append(empty);
      return;
    }

    filtered.forEach(item => {
      const article = document.createElement("article");
      article.className = "publication-entry";

      const publicationYear = document.createElement("span");
      publicationYear.className = "publication-year";
      publicationYear.textContent = item.year;

      const copy = document.createElement("div");
      const title = document.createElement("h2");
      title.textContent = item.title;
      const citation = document.createElement("p");
      citation.textContent = item.citation;
      copy.append(title, citation);

      article.append(publicationYear, copy);
      if (item.url) {
        const link = document.createElement("a");
        link.className = "publication-link";
        link.href = item.url;
        link.target = "_blank";
        link.rel = "noreferrer";
        link.textContent = "View publication";
        article.append(link);
      }
      list.append(article);
    });
  };

  fetch("/data/publications-2026.json")
    .then(response => {
      if (!response.ok) throw new Error("Publication data could not be loaded.");
      return response.json();
    })
    .then(data => {
      publications = data.publications;
      [...new Set(publications.map(item => item.year))].forEach(value => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = value;
        year.append(option);
      });
      renderPublications();
    })
    .catch(() => {
      summary.textContent = "The publication archive could not be loaded. Please try again later.";
    });

  search.addEventListener("input", renderPublications);
  year.addEventListener("change", renderPublications);
}

const contactForm = document.querySelector("#contact-form");
if (contactForm) {
  contactForm.addEventListener("submit", event => {
    event.preventDefault();
    const data = new FormData(contactForm);
    const subject = `[ETAL website] ${data.get("topic")}`;
    const body = `Name: ${data.get("name")}\nEmail: ${data.get("email")}\n\n${data.get("message")}`;
    document.querySelector("#form-status").textContent = "Opening an email draft for your review.";
    window.location.href = `mailto:travis.thomas@ufl.edu?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  });
}
