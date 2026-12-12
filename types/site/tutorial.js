// ============================================================
// types/site/tutorial.js — The site tutorial (Help → Tutorial: a site, or
// 🎓 on the start screen): a small site (types/site/) whose pages teach
// sites by doing: the site's cards (open, drag, groups, new pages), its
// menu (tabs on top, a list on the side, none), links between its files,
// ▶ Preview and the exports. A site is made of files, so these are
// written in a temporary folder and site.gl opened from there
// (ui/project.js openTutorial); nothing else is kept.
// The tutorial is in English, French and Spanish: each page's title
// (tr: { fr, es }) and texts carry their ::lang:fr / ::lang:es blocks.
// ============================================================

const page = (title, nextid, body, tr) => String.raw`.project {${title}} type:page glversion:2 width:1200 height:600 nextid:${nextid}
.version {lang} label:Language values:en,fr,es
.style.text {hint} fontSize:24 fontColor:@dark textAlign:left verticalAlign:top
.page {${title}} id:1
	::lang:fr {${tr.fr}}
	::lang:es {${tr.es}}
.text id:2 x:60 y:40 width:1080 height:90 fontSize:28 fontColor:@primary textAlign:left verticalAlign:top
	# ${title}
	::lang:fr
		# ${tr.fr}
	::lang:es
		# ${tr.es}
${body}`;

export const SITE_TUTORIAL_FILES = {
    'site.gl': String.raw`.project {Site tutorial} type:site
.version {lang} label:Language values:en,fr,es
.home {index.gl} title:"Start here"
	::lang:fr {Commencez ici}
	::lang:es {Empieza aquí}
.section {Pages}
	::lang:fr {Pages}
	::lang:es {Páginas}
.entry {menu.gl} title:"The menu"
	::lang:fr {Le menu}
	::lang:es {El menú}
.entry {preview.gl} title:"Preview and export"
	::lang:fr {Aperçu et export}
	::lang:es {Vista previa y exportar}
.entry {languages.gl} title:"Languages"
	::lang:fr {Langues}
	::lang:es {Idiomas}
.entry {talk.gl} title:"A talk"
	::lang:fr {Une présentation}
	::lang:es {Una presentación}
`,

    'index.gl': page('Start here', 40, String.raw`.text id:3 style:hint x:60 y:150 width:1080 height:420
	A **site** ties pages (and talks) together: one export of them all, with a menu on every page. The site itself is a short list, **site.gl**; each page stays a file of its own, which opens, edits and exports alone.

	You opened this page from the site's tab, where its files are **cards**:

	- **Double-click** a card to open it in a tab (as you just did); the site's tab is still there, at the top.
	- **Drag** a card to change the order; dropped under a group's heading, a page joins the group.
	- **Right-click** a card: Open, Make it the home page, Move to a group, Copy link, Remove from the site (the file stays).
	- **＋ New page** and **＋ New talk** make a file next to site.gl; **Add existing…** picks one; **＋ Group** adds a group.
	::lang:fr
		Un **site** réunit des pages (et des présentations) : un seul export pour toutes, avec un menu sur chaque page. Le site lui-même est une courte liste, **site.gl** ; chaque page reste un fichier à part, qui s'ouvre, se modifie et s'exporte seul.

		Vous avez ouvert cette page depuis l'onglet du site, où ses fichiers sont des **cartes** :

		- **Double-cliquez** sur une carte pour l'ouvrir dans un onglet (comme vous venez de le faire) ; l'onglet du site est toujours là, en haut.
		- **Faites glisser** une carte pour changer l'ordre ; déposée sous le titre d'un groupe, une page rejoint le groupe.
		- **Clic droit** sur une carte : Open, Make it the home page, Move to a group, Copy link, Remove from the site (le fichier reste).
		- **＋ New page** et **＋ New talk** créent un fichier à côté de site.gl ; **Add existing…** en choisit un ; **＋ Group** ajoute un groupe.
	::lang:es
		Un **sitio** reúne páginas (y presentaciones): una sola exportación para todas, con un menú en cada página. El sitio en sí es una lista corta, **site.gl**; cada página sigue siendo un archivo propio, que se abre, se edita y se exporta por separado.

		Abriste esta página desde la pestaña del sitio, donde sus archivos son **tarjetas**:

		- **Haz doble clic** en una tarjeta para abrirla en una pestaña (como acabas de hacer); la pestaña del sitio sigue ahí, arriba.
		- **Arrastra** una tarjeta para cambiar el orden; soltada bajo el título de un grupo, la página se une al grupo.
		- **Haz clic derecho** en una tarjeta: Open, Make it the home page, Move to a group, Copy link, Remove from the site (el archivo se queda).
		- **＋ New page** y **＋ New talk** crean un archivo junto a site.gl; **Add existing…** elige uno; **＋ Group** añade un grupo.
.text id:4 style:hint x:60 y:600 width:1080 height:120
	Next, open **The menu** from the site's tab, or follow this link: [the menu](menu.gl). Links between the files of the site work in the editor, in ▶ Preview and in the exports.
	::lang:fr
		Ensuite, ouvrez **Le menu** depuis l'onglet du site, ou suivez ce lien : [le menu](menu.gl). Les liens entre les fichiers du site fonctionnent dans l'éditeur, dans ▶ Preview et dans les exports.
	::lang:es
		Después, abre **El menú** desde la pestaña del sitio, o sigue este enlace: [el menú](menu.gl). Los enlaces entre los archivos del sitio funcionan en el editor, en ▶ Preview y en las exportaciones.
.button id:5 shape:pill x:60 y:740 width:360 height:90 link:menu.gl fontSize:26 bg:@primary fontColor:#ffffff
	The menu →
	::lang:fr
		Le menu →
	::lang:es
		El menú →
`, { fr: 'Commencez ici', es: 'Empieza aquí' }),

    'menu.gl': page('The menu', 40, String.raw`.text id:3 style:hint x:60 y:150 width:1080 height:420
	Every exported page of the site gets a menu. In the site's tab, with no card selected, the panel sets where it goes:

	- **Tabs on top** (the default): each page is a tab; a **group** of two or more pages is a tab with a dropdown (here: *Pages*); a group of one page is a tab with the group's name. On a phone the tabs fold under ☰.
	- **A list on the side**: groups as headings, with *previous* and *next* under each page, for pages read in order (a course, a report).
	- **None**: no menu; link the pages yourself, with links and buttons.

	Talks (slides) in a site get a small corner link back to the home page instead.
	::lang:fr
		Chaque page exportée du site reçoit un menu. Dans l'onglet du site, sans carte sélectionnée, le panneau règle où il se place :

		- **Tabs on top** (par défaut) : chaque page est un onglet ; un **groupe** de deux pages ou plus est un onglet avec une liste déroulante (ici : *Pages*) ; un groupe d'une seule page est un onglet au nom du groupe. Sur un téléphone, les onglets se replient sous ☰.
		- **A list on the side** : les groupes en titres, avec *previous* et *next* sous chaque page, pour des pages lues dans l'ordre (un cours, un rapport).
		- **None** : pas de menu ; reliez les pages vous-même, avec des liens et des boutons.

		Les présentations (diapositives) d'un site ont à la place un petit lien en coin vers la page d'accueil.
	::lang:es
		Cada página exportada del sitio recibe un menú. En la pestaña del sitio, sin ninguna tarjeta seleccionada, el panel decide dónde va:

		- **Tabs on top** (por defecto): cada página es una pestaña; un **grupo** de dos o más páginas es una pestaña con un desplegable (aquí: *Páginas*); un grupo de una sola página es una pestaña con el nombre del grupo. En un móvil las pestañas se pliegan bajo ☰.
		- **A list on the side**: los grupos como títulos, con *previous* y *next* bajo cada página, para páginas que se leen en orden (un curso, un informe).
		- **None**: sin menú; enlaza tú las páginas, con enlaces y botones.

		Las presentaciones (diapositivas) de un sitio llevan en su lugar un pequeño enlace en la esquina a la página de inicio.
.text id:4 style:hint x:60 y:600 width:1080 height:100
	Try each one, and look at the result with **▶ Preview** in the site's tab. Then open [Preview and export](preview.gl).
	::lang:fr
		Essayez chacun, et regardez le résultat avec **▶ Preview** dans l'onglet du site. Puis ouvrez [Aperçu et export](preview.gl).
	::lang:es
		Prueba cada uno y mira el resultado con **▶ Preview** en la pestaña del sitio. Luego abre [Vista previa y exportar](preview.gl).
.button id:5 shape:pill x:60 y:720 width:420 height:90 link:preview.gl fontSize:26 bg:@primary fontColor:#ffffff
	Preview and export →
	::lang:fr
		Aperçu et export →
	::lang:es
		Vista previa y exportar →
`, { fr: 'Le menu', es: 'El menú' }),

    'preview.gl': page('Preview and export', 40, String.raw`.text id:3 style:hint x:60 y:150 width:1080 height:380
	**▶ Preview** (F5), in the site's tab or a page's, shows the site as exported without writing anything, unsaved changes included: the menu works, links go from page to page, a talk opens full screen (Esc comes back). The bar on top switches between full, tablet and phone width; on a phone each page is laid out again to stay readable.

	**HTML** (bottom left, in the site's tab) exports the whole site:

	- **One file**: site.html, holding every page and talk, to send to someone.
	- **A folder of files**: a folder next to site.gl (site_html) with every page as its own .html, the home page as index.html, links between them rewritten: upload it as it is to put the site online.
	::lang:fr
		**▶ Preview** (F5), dans l'onglet du site ou d'une page, montre le site tel qu'exporté sans rien écrire, modifications non enregistrées comprises : le menu fonctionne, les liens mènent de page en page, une présentation s'ouvre en plein écran (Esc pour revenir). La barre du haut passe de la pleine largeur à celle d'une tablette ou d'un téléphone ; sur un téléphone, chaque page est remise en page pour rester lisible.

		**HTML** (en bas à gauche, dans l'onglet du site) exporte tout le site :

		- **One file** : site.html, avec toutes les pages et présentations, à envoyer à quelqu'un.
		- **A folder of files** : un dossier à côté de site.gl (site_html) avec chaque page dans son propre .html, la page d'accueil en index.html et les liens entre elles réécrits : mettez-le en ligne tel quel pour publier le site.
	::lang:es
		**▶ Preview** (F5), en la pestaña del sitio o de una página, muestra el sitio tal como se exporta sin escribir nada, cambios sin guardar incluidos: el menú funciona, los enlaces van de página en página, una presentación se abre a pantalla completa (Esc para volver). La barra superior cambia entre ancho completo, tableta y móvil; en un móvil cada página se recoloca para seguir siendo legible.

		**HTML** (abajo a la izquierda, en la pestaña del sitio) exporta todo el sitio:

		- **One file**: site.html, con todas las páginas y presentaciones, para enviárselo a alguien.
		- **A folder of files**: una carpeta junto a site.gl (site_html) con cada página en su propio .html, la página de inicio como index.html y los enlaces entre ellas reescritos: súbela tal cual para publicar el sitio.
.text id:4 style:hint x:60 y:560 width:1080 height:100
	A site has no PDF: its pages and talks each have theirs. To give all the pages one look, have them import the same theme library. Next: [the site in several languages](languages.gl).
	::lang:fr
		Un site n'a pas de PDF : ses pages et présentations ont chacune le leur. Pour donner le même style à toutes les pages, faites-leur importer la même bibliothèque de thème. Ensuite : [le site en plusieurs langues](languages.gl).
	::lang:es
		Un sitio no tiene PDF: sus páginas y presentaciones tienen cada una el suyo. Para dar a todas las páginas el mismo aspecto, haz que importen la misma biblioteca de tema. Siguiente: [el sitio en varios idiomas](languages.gl).
.button id:5 shape:pill x:60 y:680 width:360 height:90 link:languages.gl fontSize:26 bg:@primary fontColor:#ffffff
	Languages →
	::lang:fr
		Langues →
	::lang:es
		Idiomas →
`, { fr: 'Aperçu et export', es: 'Vista previa y exportar' }),

    'languages.gl': page('In several languages', 40, String.raw`.text id:3 style:hint x:60 y:150 width:1080 height:420
	This site is written in English, French and Spanish: change **Language** in the toolbar. Each page has its languages (*Project settings → Versions*; **Ctrl+K**, then *languages*, shows where), and so does the site, in the site's own settings.

	- The **menu's titles** are translated in site.gl, under each entry's line; the site's 🌐 **Translations** table lists them. An entry without a title of its own shows its page's title, translated in the page.
	- On the exported site the menu follows the reader's language, and the language chosen on one page stays on the next.

	Try it: **▶ Preview** in the site's tab, then change the language on a page and go to another.
	::lang:fr
		Ce site est écrit en anglais, en français et en espagnol : changez **Language** dans la barre d'outils. Chaque page a ses langues (*Project settings → Versions* ; **Ctrl+K**, puis *languages*, montre où), et le site aussi, dans ses propres réglages.

		- Les **titres du menu** sont traduits dans site.gl, sous la ligne de chaque entrée ; le tableau 🌐 **Translations** du site les liste. Une entrée sans titre propre affiche le titre de sa page, traduit dans la page.
		- Sur le site exporté, le menu suit la langue du lecteur, et la langue choisie sur une page reste sur la suivante.

		Essayez : **▶ Preview** dans l'onglet du site, puis changez la langue sur une page et passez à une autre.
	::lang:es
		Este sitio está escrito en inglés, francés y español: cambia **Language** en la barra de herramientas. Cada página tiene sus idiomas (*Project settings → Versions*; **Ctrl+K**, luego *languages*, muestra dónde), y el sitio también, en sus propios ajustes.

		- Los **títulos del menú** se traducen en site.gl, bajo la línea de cada entrada; la tabla 🌐 **Translations** del sitio los muestra. Una entrada sin título propio muestra el título de su página, traducido en la página.
		- En el sitio exportado, el menú sigue el idioma del lector, y el idioma elegido en una página se mantiene en la siguiente.

		Pruébalo: **▶ Preview** en la pestaña del sitio, luego cambia el idioma en una página y ve a otra.
.text id:4 style:hint x:60 y:600 width:1080 height:100
	The last card is a talk: [open it](talk.gl).
	::lang:fr
		La dernière carte est une présentation : [ouvrez-la](talk.gl).
	::lang:es
		La última tarjeta es una presentación: [ábrela](talk.gl).
.button id:5 shape:pill x:60 y:720 width:360 height:90 link:talk.gl fontSize:26 bg:@primary fontColor:#ffffff
	A talk →
	::lang:fr
		Une présentation →
	::lang:es
		Una presentación →
`, { fr: 'En plusieurs langues', es: 'En varios idiomas' }),

    'talk.gl': String.raw`.project {A talk} glversion:2 width:1920 height:1080 nextid:20
.version {lang} label:Language values:en,fr,es
.slide {A talk in a site} id:1
	::lang:fr {Une présentation dans un site}
	::lang:es {Una presentación en un sitio}
.text id:2 x:160 y:200 width:1600 height:160 fontSize:80 fontColor:@primary textAlign:center verticalAlign:center
	A talk in a site
	::lang:fr
		Une présentation dans un site
	::lang:es
		Una presentación en un sitio
.text id:3 x:260 y:420 width:1400 height:400 fontSize:36 textAlign:center verticalAlign:top
	Slides are files of a site too: **＋ New talk** in the site's tab makes one.

	Exported with the site, it opens full screen, with a corner link back to the home page.
	::lang:fr
		Les diapositives sont aussi des fichiers du site : **＋ New talk** dans l'onglet du site en crée une.

		Exportée avec le site, la présentation s'ouvre en plein écran, avec un lien en coin vers la page d'accueil.
	::lang:es
		Las diapositivas también son archivos del sitio: **＋ New talk** en la pestaña del sitio crea una.

		Exportada con el sitio, la presentación se abre a pantalla completa, con un enlace en la esquina a la página de inicio.
.slide {Back} id:10
	::lang:fr {Retour}
	::lang:es {Volver}
.text id:11 x:160 y:300 width:1600 height:200 fontSize:56 textAlign:center verticalAlign:center
	That's all: go back to the site's tab and press **▶ Preview**.
	::lang:fr
		C'est tout : revenez à l'onglet du site et appuyez sur **▶ Preview**.
	::lang:es
		Eso es todo: vuelve a la pestaña del sitio y pulsa **▶ Preview**.
.button id:12 shape:pill x:760 y:600 width:400 height:110 link:index.gl fontSize:36 bg:@primary fontColor:#ffffff
	Start here
	::lang:fr
		Commencez ici
	::lang:es
		Empieza aquí
`,
};
