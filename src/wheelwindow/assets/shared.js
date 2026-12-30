// Shared UI for all standalone reports. The theme is the only saved preference.
function toolsForPage(translate, glyphFor) {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const root = document.documentElement;
  const theme = document.getElementById("theme");
  const savedKey = "wheelwindow:appearance";
  let choice;
  try {
    if (location.protocol.startsWith("http")) choice = localStorage.getItem(savedKey);
  } catch {}
  const dark = () => choice === "dark" || (choice !== "light" && media.matches);
  function applyTheme() {
    const night = dark();
    root.dataset.theme = night ? "dark" : "light";
    document.querySelector('meta[name="theme-color"]').content = night ? "#17191f" : "#ffffff";
    theme.replaceChildren(glyphFor(night ? "sun" : "moon"));
    theme.title = night ? translate("Switch to light mode","切换到浅色") : translate("Switch to dark mode","切换到深色");
    theme.setAttribute("aria-label", theme.title);
  }
  theme.onclick = () => {
    choice = dark() ? "light" : "dark";
    applyTheme();
    try {
      if (location.protocol.startsWith("http")) localStorage.setItem(savedKey, choice);
    } catch {}
  };
  media.addEventListener("change",applyTheme);
  function update() {
    applyTheme();
    const language = document.getElementById("lang");
    language.lang = translate("zh-CN","en");
    language.replaceChildren(glyphFor("globe"),translate("中文","English"));
    language.title = translate("切换到中文","Switch to English");
    // Preserve the project or example in the URL when navigating past the rail.
    document.querySelector("nav [aria-current]").onclick = event => {
      if (event.altKey || event.ctrlKey || event.shiftKey || event.metaKey) return;
      event.preventDefault();
      window.scrollTo(0, 0);
    };
    const skip = document.querySelector(".skip");
    skip.onclick = event => {
      event.preventDefault();
      document.getElementById("content").focus();
    };
  }
  // Only a public, explicitly requested lookup can prefill another hosted tool.
  function linkFiles(release) {
    const link = new URL("https://a842869143-source.github.io/wheelwindow/files.html");
    link.searchParams.set("lang", translate("en", "zh"));
    if (release) {
      link.hash = "check?" + new URLSearchParams({name:release.project, version:release.version});
    }
    document.getElementById("fileAudit").href = link.href;
  }
  function wheel(states, selected, title) {
    const ns = "http://www.w3.org/2000/svg";
    const view = document.createElementNS(ns, "svg");
    view.setAttribute("viewBox","0 0 100 100");
    view.setAttribute("aria-hidden","true");
    const n = states.length;
    const gap = Math.min(0.18, 0.012 * n);
    const mark = document.createElement("div");
    mark.className = "wheel";
    mark.setAttribute("role","img");
    mark.setAttribute("aria-label",title);
    // Follow table order clockwise, starting at twelve o'clock. The dot follows the selection.
    states.forEach((state, i) => {
      const a = document.createElementNS(ns, "circle");
      a.setAttribute("cx", "50");
      a.setAttribute("cy", "50");
      a.setAttribute("r", "39");
      a.setAttribute("class", state);
      a.setAttribute("pathLength", n);
      a.setAttribute("stroke-dasharray", [1-gap, n-1+gap].join(" "));
      a.setAttribute("transform", "rotate("+(-90+360*(i+gap/2)/n)+" 50 50)");
      view.append(a);
    });
    if (selected >= 0 && selected < n) {
      const dot = document.createElementNS(ns, "circle");
      dot.setAttribute("class","pin");
      dot.setAttribute("cx","50");
      dot.setAttribute("cy","2.5");
      dot.setAttribute("r","2.3");
      dot.setAttribute("transform","rotate("+360*(selected+0.5)/n+" 50 50)");
      view.append(dot);
    }
    const score = document.createElement("span");
    const count = document.createElement("strong");
    count.textContent = states.filter(s=>s==="ok" || s==="ready").length;
    score.append(count, "/"+n);
    mark.classList.toggle("dense", n > 9);
    mark.append(view,score);
    return mark;
  }
  return {update, wheel, linkFiles};
}
