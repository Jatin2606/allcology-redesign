const COLLECTIONS = ["Projects", "Publications", "Team", "Presentations"];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("Allcology")
    .addItem("Set up content sheets", "setupContentSheets")
    .addSeparator()
    .addItem("Publish website", "publishWebsite")
    .addToUi();
}

function setupContentSheets() {
  const spreadsheet = SpreadsheetApp.getActive();
  const headers = {
    Projects: ["title", "slug", "status", "summary", "image", "imageAlt", "link", "body1", "body2", "body3", "image2", "image2Alt", "image3", "image3Alt", "resource1Label", "resource1Url", "resource2Label", "resource2Url"],
    Publications: ["year", "title", "authors", "journal", "url"],
    Team: ["name", "role", "institution", "bio", "image"],
    Presentations: ["year", "title", "event", "location"]
  };

  COLLECTIONS.forEach(function(name) {
    ["Draft_" + name, "Published_" + name].forEach(function(sheetName) {
      let sheet = spreadsheet.getSheetByName(sheetName);
      if (!sheet) sheet = spreadsheet.insertSheet(sheetName);
      if (sheet.getLastRow() === 0) {
        sheet.getRange(1, 1, 1, headers[name].length).setValues([headers[name]]);
        sheet.setFrozenRows(1);
        sheet.getRange(1, 1, 1, headers[name].length).setFontWeight("bold");
        sheet.autoResizeColumns(1, headers[name].length);
      }
    });
  });

  SpreadsheetApp.getUi().alert("The Allcology content sheets are ready.");
}

function publishWebsite() {
  const ui = SpreadsheetApp.getUi();
  const answer = ui.alert(
    "Publish website",
    "Replace the public website content with the current draft rows?",
    ui.ButtonSet.YES_NO
  );
  if (answer !== ui.Button.YES) return;

  const spreadsheet = SpreadsheetApp.getActive();
  COLLECTIONS.forEach(function(name) {
    const draft = spreadsheet.getSheetByName("Draft_" + name);
    const published = spreadsheet.getSheetByName("Published_" + name);
    if (!draft || !published) throw new Error("Run Set up content sheets first.");
    const values = draft.getDataRange().getValues();
    published.clearContents();
    if (values.length) published.getRange(1, 1, values.length, values[0].length).setValues(values);
    published.setFrozenRows(1);
  });

  const deployHook = PropertiesService.getScriptProperties().getProperty("VERCEL_DEPLOY_HOOK");
  if (deployHook) {
    UrlFetchApp.fetch(deployHook, { method: "post", muteHttpExceptions: true });
  }
  ui.alert("Website content published.");
}

function doGet(event) {
  if (!event || event.parameter.action !== "published") {
    return jsonResponse({ error: "Unknown action" });
  }

  const result = {};
  COLLECTIONS.forEach(function(name) {
    result[name.toLowerCase()] = readSheet("Published_" + name);
  });
  return jsonResponse(result);
}

function readSheet(sheetName) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const values = sheet.getDataRange().getDisplayValues();
  const headers = values.shift();
  return values
    .filter(function(row) { return row.some(function(cell) { return cell !== ""; }); })
    .map(function(row) {
      return headers.reduce(function(record, header, index) {
        const value = row[index] || "";
        record[header] = header === "year" && value ? Number(value) : value;
        return record;
      }, {});
    });
}

function jsonResponse(value) {
  return ContentService
    .createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
