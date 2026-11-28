const hostStatus = document.querySelector("#host");
const install = document.querySelector("#install");

function showPreview(message) {
  hostStatus.textContent = message;
  install.hidden = false;
}

// Office supplies the host name. The request uses no mailbox APIs.
if (typeof globalThis.Office?.onReady === "function") {
  Office.onReady().then(info => {
    if (info.host === Office.HostType.Outlook) {
      hostStatus.textContent = "Running in Outlook.";
    } else {
      showPreview("Browser preview of the Outlook pane.");
    }
  }).catch(error => {
    showPreview("Office.js could not initialize. You can still run the browser preview.");
    console.error("Office initialization failed.", error);
  });
} else {
  showPreview("Office.js could not load. You can still run the browser preview.");
}
