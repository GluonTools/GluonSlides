// ============================================================
// ui/cvExample.js — "📄 Example: a CV and a web page from one list" (the
// start screen; docs/flow.md, step 4): a project folder where what you
// did is written once, as entries (entries.gl: .job, .degree, .paper,
// .talk lines), and two pages show it, each with its own look:
//   CV.gl         a page as wide as an A4 sheet (cv-theme.gl), printed
//                 to PDF on A4 sheets, an entry never cut by a sheet's end
//   web.gl        a personal web page (web-theme.gl): the same entries
//                 as cards
// Both choose with queries (.query from:talk where:"'selected' in tags"
// sort:-date): nothing in them is placed by hand.
// ============================================================

export const CV_ENTRIES = `# What you did, written once: one line per job, degree, paper, talk.
# CV.gl and web.gl show these with queries (.query from:talk …), each in
# its own look (cv-theme.gl, web-theme.gl). Add a line here and both pages
# show it; tags:selected puts an entry in the short lists.

.job title:Researcher org:"Your Lab" place:Paris start:2023 end:now tags:selected
\tLayouts that place themselves: documents written as lists of what they say.
.job title:"PhD student" org:"Your University" place:Lyon start:2019 end:2023
\tNumerical methods for transport equations, taught two courses.
.job title:"Research intern" org:"A Company" place:Berlin start:2018 end:2018

.degree title:"PhD in Applied Mathematics" org:"Your University" year:2023 tags:selected
.degree title:"MSc in Mathematics" org:"Another University" year:2019

.paper title:"Documents that lay themselves out" authors:"Your Name, A. Colleague" venue:"Journal of Examples" year:2025 tags:selected url:https://example.org/paper1
.paper title:"Flowing components for slides" authors:"Your Name" venue:"Proceedings of an Example Conference" year:2024 tags:selected
.paper title:"Transport on graphs" authors:"A. Colleague, Your Name, B. Other" venue:"Examples in Analysis" year:2022

.talk title:"Slides with no positions" date:2025-06 venue:"Example Conference, Lyon" tags:"selected, invited"
\tWhy a talk can be a list of what it says, and the theme can do the rest.
.talk title:"Entries, queries and themes" date:2025-02 venue:"Seminar, Paris" tags:selected
.talk title:"Transport on graphs" date:2022-11 venue:"Workshop, Berlin"
.talk title:"A first result" date:2021-05 venue:"Doctoral day, Lyon"
`;

export const CV_THEME = `# The CV's look: its colours, its type, its margins, and how each
# kind of entry is drawn (.function {job} flow …). Change a component and
# every entry of its kind follows.

.palette primary:#1e3a5f accent:#b45309 muted:#64748b
.defaults.text fontFamily:"Source Sans 3" fontSize:14 fontColor:#1f2937 textAlign:left verticalAlign:top
.markdown h1:2.4 h2:1.25 h3:1.05 color:@primary
.flow padding:"56 64" gap:10

.function {job} flow gap:2
\ttitle org start end about? place?:
\t.row
\t\t.text
\t\t\t**.title**, .org
\t\t.text width:130 textAlign:right fontColor:@muted
\t\t\t.start – .end
\t.text fontColor:@muted fontSize:13
\t\t.about

.function {degree} flow
\ttitle org year:
\t.row
\t\t.text
\t\t\t**.title**, .org
\t\t.text width:130 textAlign:right fontColor:@muted
\t\t\t.year

.function {paper} flow
\ttitle authors venue year url?:
\t.text
\t\t.authors (.year). **.title**. *.venue*.

.function {talk} flow
\ttitle date venue about? slides?:
\t.row
\t\t.text
\t\t\t**.title**, .venue
\t\t.text width:130 textAlign:right fontColor:@muted
\t\t\t.date
`;

export const CV_PAGE = `# Your CV: a page as wide as an A4 sheet. Export → PDF prints it on A4
# sheets, an entry never cut by a sheet's end. What it lists comes from
# entries.gl (the queries choose), how it looks from cv-theme.gl.
.import {cv-theme.gl}
.include {entries.gl}
.project {CV} type:page glversion:5 width:794 height:1123 grid:20 darkmode:no citestyle:numeric nextid:13
.page {CV} id:1
.text id:2
\t# Your Name
.text id:3 fontColor:@muted
\tResearcher in applied mathematics · Paris · your.name@example.org · example.org
.text id:4
\t## Experience
.query id:5 from:job sort:-start gap:10
.text id:6
\t## Education
.query id:7 from:degree sort:-year gap:6
.text id:8
\t## Selected publications
.query id:9 from:paper where:"'selected' in tags" sort:-year gap:6
.text id:10
\t## Talks
.query id:11 from:talk sort:-date gap:6
.text id:12 fontColor:@muted fontSize:12
\tThe entries are in entries.gl; web.gl shows them as a web page.
`;

export const WEB_THEME = `# The web page's look: the same entries as cards.
.palette primary:#0f172a accent:#0d9488 muted:#64748b
.defaults.text fontFamily:Inter fontSize:20 fontColor:#1f2937 textAlign:left verticalAlign:top
.markdown h1:2.6 h2:1.5 color:@primary
.flow padding:"64 120" gap:24

.function {talk} flow
\ttitle date venue about? slides?:
\t.column gap:6 padding:24 bg:#f8fafc borderCol:#e2e8f0 borderWidth:1 radius:14
\t\t.text fontColor:@accent fontSize:16
\t\t\t.date · .venue
\t\t.text fontSize:24
\t\t\t**.title**
\t\t.text fontColor:@muted
\t\t\t.about

.function {paper} flow
\ttitle authors venue year url?:
\t.column gap:4
\t\t.text fontSize:22
\t\t\t**.title**
\t\t.text fontColor:@muted fontSize:18
\t\t\t.authors · *.venue*, .year
`;

export const WEB_PAGE = `# A personal web page from the same entries as the CV (entries.gl),
# in its own look (web-theme.gl). Export it as HTML.
.import {web-theme.gl}
.include {entries.gl}
.project {Your Name} type:page glversion:5 width:1200 height:900 grid:20 darkmode:no citestyle:numeric nextid:9
.page {Home} id:1
.text id:2
\t# Your Name
.text id:3
\tI work on documents that lay themselves out. This page and my CV are drawn from one list of entries.
.text id:4
\t## Talks
.query id:5 from:talk where:"'selected' in tags" sort:-date gap:16
.text id:6
\t## Papers
.query id:7 from:paper sort:-year gap:20
.text id:8 fontColor:@muted fontSize:16
\tAll the talks: see the CV.
`;

/** The example's files ({ path: text }); 'project.gl' is the CV (named after the folder). */
export function cvExampleFiles() {
    return {
        'project.gl': CV_PAGE,
        'cv-theme.gl': CV_THEME,
        'entries.gl': CV_ENTRIES,
        'web.gl': WEB_PAGE,
        'web-theme.gl': WEB_THEME,
        'bibliography.bib': '',
    };
}
