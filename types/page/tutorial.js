// ============================================================
// types/page/tutorial.js — The page tutorial (Help → Tutorial: a page, or
// 🎓 on the start screen): a page (types/page/) that teaches pages by
// doing: each part says what to try on itself (moving around with the
// minimap and the outline, objects where you are, appearing on scroll
// and a scroll stepper (steps and a variable as you scroll, pinned),
// a plot with a slider, a glue that becomes a column on a phone, links
// and buttons, Preview and export). Written in the .gl format, so it is
// also an example of a page (Ctrl+E shows it). Opened in a tab of its
// own, not saved (ui/project.js openTutorial: a temporary folder,
// so Export works).
// ============================================================

export const PAGE_TUTORIAL_GL = String.raw`# GluonSlides page tutorial
.project {Page tutorial} type:page glversion:2 width:1200 height:600 grid:20 nextid:300
.version {lang} label:Language values:en,fr,es
.style.text {hint} fontSize:24 fontColor:@dark textAlign:left verticalAlign:top
.style.text {h2} fontSize:24 fontColor:@primary textAlign:left verticalAlign:top

.page {Page tutorial} id:1
	::lang:fr {Tutoriel de page}
	::lang:es {Tutorial de página}
.text id:2 name:top x:60 y:30 width:1080 height:100 fontSize:30 fontColor:@primary textAlign:left verticalAlign:top
	# A page, by doing
	::lang:fr
		# Une page, en pratique
	::lang:es
		# Una página, practicando
.text id:3 style:hint x:60 y:150 width:1080 height:150
	A **page** is one long sheet that scrolls, for a write-up, a project page or an interactive post: the same texts, figures, plots and sliders as slides, read from top to bottom instead of click by click. Each part below says what to try, on the page itself. Change anything: this page is not saved.
	::lang:fr
		Une **page** est une longue feuille qui défile, pour un compte rendu, une page de projet ou un article interactif : les mêmes textes, figures, graphiques et curseurs que les diapositives, lus de haut en bas et non clic par clic. Chaque partie dit quoi essayer, sur la page même. Modifiez tout : cette page n'est pas enregistrée.
	::lang:es
		Una **página** es una hoja larga que se desplaza, para un informe, la página de un proyecto o un artículo interactivo: los mismos textos, figuras, gráficas y deslizadores que en las diapositivas, leídos de arriba abajo en vez de clic a clic. Cada parte dice qué probar, en la propia página. Cambia lo que quieras: esta página no se guarda.

.text id:10 style:h2 x:60 y:340 width:1080 height:70
	## Moving around
	::lang:fr
		## Se déplacer
	::lang:es
		## Moverse por la página
.text id:11 style:hint x:60 y:420 width:640 height:260
	On the left, the **minimap** shows the whole page small, with a frame on the part you see. **Click or drag on it** to go anywhere. Under it, the **outline** lists the headings (texts starting with ${'`'}#${'`'}): a click goes to one.

	The button on the right goes to the end of the page, by a link to an object named *end* (its **Name** in the panel).
	::lang:fr
		À gauche, la **minicarte** montre toute la page en petit, avec un cadre sur la partie visible. **Cliquez ou glissez dessus** pour aller n'importe où. En dessous, le **plan** liste les titres (textes commençant par ${'`'}#${'`'}) : un clic y mène.

		Le bouton à droite va à la fin de la page, par un lien vers un objet nommé *end* (son **Name** dans le panneau).
	::lang:es
		A la izquierda, el **minimapa** muestra toda la página en pequeño, con un marco en la parte que ves. **Haz clic o arrastra en él** para ir a cualquier sitio. Debajo, el **esquema** lista los títulos (textos que empiezan por ${'`'}#${'`'}): un clic te lleva a uno.

		El botón de la derecha va al final de la página, con un enlace a un objeto llamado *end* (su **Name** en el panel).
.button id:12 shape:pill x:760 y:470 width:360 height:90 link:#end fontSize:26 bg:@primary fontColor:#ffffff
	Go to the end ↓
	::lang:fr
		Aller à la fin ↓
	::lang:es
		Ir al final ↓

.text id:20 style:h2 x:60 y:740 width:1080 height:70
	## Objects where you are
	::lang:fr
		## Des objets là où vous êtes
	::lang:es
		## Objetos donde estás
.text id:21 style:hint x:60 y:820 width:1080 height:140
	Scroll down a bit, then add a **Text** or a **Shape** from the toolbar: it goes where you are, not at the top. The page has no fixed height: it ends under its lowest object (the dashed line at the bottom), and grows when you put something lower. There is always room below to keep going.
	::lang:fr
		Descendez un peu, puis ajoutez **Text** ou **Shape** depuis la barre d'outils : l'objet arrive là où vous êtes, pas en haut. La page n'a pas de hauteur fixe : elle finit sous son objet le plus bas (la ligne pointillée en bas) et s'agrandit quand vous placez quelque chose plus bas. Il reste toujours de la place pour continuer.
	::lang:es
		Baja un poco y añade **Text** o **Shape** desde la barra de herramientas: el objeto aparece donde estás, no arriba. La página no tiene altura fija: termina bajo su objeto más bajo (la línea discontinua de abajo) y crece cuando pones algo más abajo. Siempre hay sitio debajo para seguir.

.text id:30 style:h2 x:60 y:1020 width:1080 height:70
	## Appearing as you scroll
	::lang:fr
		## Apparaître au défilement
	::lang:es
		## Aparecer al desplazarse
.text id:31 style:hint x:60 y:1100 width:620 height:200
	Select the box on the right: in the panel, **On the page** is *Appears when scrolled into view* (the ↓ mark on the canvas). In the exported page it fades in when the reader gets to it.
	::lang:fr
		Sélectionnez la boîte à droite : dans le panneau, **On the page** vaut *Appears when scrolled into view* (la marque ↓ sur le canevas). Dans la page exportée, elle apparaît en fondu quand le lecteur y arrive.
	::lang:es
		Selecciona el recuadro de la derecha: en el panel, **On the page** es *Appears when scrolled into view* (la marca ↓ en el lienzo). En la página exportada aparece con un fundido cuando el lector llega a él.
.shape id:32 x:740 y:1110 width:380 height:170 radius:20 bg:#dbeafe borderCol:@primary borderWidth:3 step:2
.text id:33 x:740 y:1110 width:380 height:170 fontSize:28 fontColor:@primary textAlign:center verticalAlign:center step:2
	I fade in
	::lang:fr
		J'apparais en fondu
	::lang:es
		Aparezco con un fundido
.text id:34 style:hint x:60 y:1380 width:540 height:620
	The band on the right is a **scroll stepper** (Interactive ▾ → Scroll stepper), cut in three steps by its marks. As the reader scrolls through it, the steps go by:

	- the three cards take turns (select one: **Appears at step**, **Until step**);
	- its line ${'`'}a: 0 -> 360${'`'} turns the square as you go (its rotation is ${'`'}=a${'`'});
	- it is **pinned**: what it holds stays on screen until the band has gone by.

	Scroll the canvas: the square turns here too. Then look at it in **▶ Preview**.
	::lang:fr
		La bande à droite est un **scroll stepper** (Interactive ▾ → Scroll stepper), découpé en trois étapes par ses marques. Quand le lecteur la fait défiler, les étapes se succèdent :

		- les trois cartes se relaient (sélectionnez-en une : **Appears at step**, **Until step**) ;
		- sa ligne ${'`'}a: 0 -> 360${'`'} fait tourner le carré au fil du défilement (sa rotation vaut ${'`'}=a${'`'}) ;
		- elle est **épinglée** : ce qu'elle contient reste à l'écran tant que la bande n'est pas passée.

		Faites défiler le canevas : le carré tourne ici aussi. Puis regardez-le dans **▶ Preview**.
	::lang:es
		La franja de la derecha es un **scroll stepper** (Interactive ▾ → Scroll stepper), dividida en tres pasos por sus marcas. Mientras el lector la recorre, los pasos van pasando:

		- las tres tarjetas se turnan (selecciona una: **Appears at step**, **Until step**);
		- su línea ${'`'}a: 0 -> 360${'`'} gira el cuadrado según avanzas (su rotación es ${'`'}=a${'`'});
		- está **fijada**: lo que contiene sigue en pantalla hasta que la franja ha pasado.

		Desplaza el lienzo: el cuadrado también gira aquí. Luego míralo en **▶ Preview**.
.stepper id:35 x:640 y:1380 width:500 height:1500 steps:3 pin:yes
	a: 0 -> 360
.text id:36 x:680 y:1400 width:420 height:180 fontSize:34 fontColor:@primary bg:#dbeafe textAlign:center verticalAlign:center until:1
	Step 1: one
	::lang:fr
		Étape 1 : un
	::lang:es
		Paso 1: uno
.text id:37 x:680 y:1400 width:420 height:180 fontSize:34 fontColor:#92400e bg:#fef3c7 textAlign:center verticalAlign:center step:2 until:2
	Step 2: two
	::lang:fr
		Étape 2 : deux
	::lang:es
		Paso 2: dos
.text id:38 x:680 y:1400 width:420 height:180 fontSize:34 fontColor:#166534 bg:#dcfce7 textAlign:center verticalAlign:center step:3
	Step 3: three
	::lang:fr
		Étape 3 : trois
	::lang:es
		Paso 3: tres
.shape id:39 x:810 y:1640 width:160 height:160 radius:16 bg:@accent rotate:"=a"

.text id:40 style:h2 x:60 y:2900 width:1080 height:70
	## Interactive, here and exported
	::lang:fr
		## Interactif, ici et à l'export
	::lang:es
		## Interactivo, aquí y al exportar
.plot id:41 x:60 y:2990 width:640 height:400 lang:python xmin:-4 xmax:4 ymin:-1.5 ymax:1.5 legend:no fontSize:22
	.curve color:@primary width:4
	y = sin(k*x)
.slider id:42 x:60 y:3410 width:640 height:70 var:k min:0.5 max:4 increment:0.1 value:1 label:"$k$" format:%.1f fontSize:26
.text id:43 style:hint x:740 y:2990 width:400 height:420
	**Drag the slider**: the curve follows, now $k = .k[%.1f]$, and so it will on the exported page.

	**Plots ▾** and **Interactive ▾** in the toolbar add plots, sliders, checkboxes, choices and animations, as on slides.
	::lang:fr
		**Faites glisser le curseur** : la courbe suit, maintenant $k = .k[%.1f]$, et elle le fera aussi sur la page exportée.

		**Plots ▾** et **Interactive ▾** dans la barre d'outils ajoutent graphiques, curseurs, cases à cocher, choix et animations, comme sur les diapositives.
	::lang:es
		**Arrastra el deslizador**: la curva lo sigue, ahora $k = .k[%.1f]$, y así lo hará en la página exportada.

		**Plots ▾** e **Interactive ▾** en la barra de herramientas añaden gráficas, deslizadores, casillas, opciones y animaciones, como en las diapositivas.

.text id:50 style:h2 x:60 y:3540 width:1080 height:70
	## Side by side, a column on a phone
	::lang:fr
		## Côte à côte, en colonne sur téléphone
	::lang:es
		## Lado a lado, en columna en el móvil
.glue id:51 name:cards x:60 y:3630 width:1080 height:220 dir:right pack:spread fit:none
.shape id:52 on:cards x:60 y:3630 width:320 height:220 radius:20 bg:#dbeafe borderCol:@primary borderWidth:3
.shape id:53 on:cards x:440 y:3630 width:320 height:220 radius:20 bg:#fef3c7 borderCol:@accent borderWidth:3
.shape id:54 on:cards x:820 y:3630 width:320 height:220 radius:20 bg:#dcfce7 borderCol:#16a34a borderWidth:3
.text id:55 style:hint x:60 y:3880 width:1080 height:200
	The three cards hang from a **glue** going across (the dashed box). On a phone the exported page is laid out again so it stays readable: objects side by side go one under the other, this row becomes a column, texts take the whole width. Open **▶ Preview** (or F5) and pick **Phone** in its bar.

	Select the glue (click its empty part): **On a phone** can keep it as it is instead. With nothing selected, the page's own **On a phone** can keep the whole page as it is, scaled down.
	::lang:fr
		Les trois cartes sont accrochées à une **glue** horizontale (le cadre pointillé). Sur téléphone, la page exportée est remise en page pour rester lisible : les objets côte à côte passent l'un sous l'autre, cette rangée devient une colonne, les textes prennent toute la largeur. Ouvrez **▶ Preview** (ou F5) et choisissez **Phone** dans sa barre.

		Sélectionnez la glue (cliquez sur sa partie vide) : **On a phone** peut la garder telle quelle. Sans rien de sélectionné, le **On a phone** de la page peut garder toute la page telle quelle, réduite.
	::lang:es
		Las tres tarjetas cuelgan de un **glue** horizontal (el recuadro discontinuo). En el móvil, la página exportada se recoloca para seguir siendo legible: los objetos lado a lado pasan uno debajo de otro, esta fila se vuelve columna y los textos ocupan todo el ancho. Abre **▶ Preview** (o F5) y elige **Phone** en su barra.

		Selecciona el glue (haz clic en su parte vacía): **On a phone** puede dejarlo tal cual. Sin nada seleccionado, el **On a phone** de la página puede dejar toda la página tal cual, reducida.

.text id:60 style:h2 x:60 y:4140 width:1080 height:70
	## Links and buttons
	::lang:fr
		## Liens et boutons
	::lang:es
		## Enlaces y botones
.text id:61 style:hint x:60 y:4220 width:1080 height:200
	Any object can link somewhere: select it and fill **Link to** in the panel (another file, ${'`'}method.gl${'`'}; an object in it, ${'`'}method.gl#results${'`'}; one here, ${'`'}#end${'`'}; an address). In a text, write a link as in Markdown: [back to the top](#top). On the canvas, the 🔗 mark follows it; Alt+click follows a link in a text.

	A **button** (Interactive ▾) is a label on a shape that follows its link when clicked. Right-click an object → **Copy link to this object**, then paste it anywhere: as a button or a text.
	::lang:fr
		Tout objet peut mener quelque part : sélectionnez-le et remplissez **Link to** dans le panneau (un autre fichier, ${'`'}method.gl${'`'} ; un objet dedans, ${'`'}method.gl#results${'`'} ; un objet ici, ${'`'}#end${'`'} ; une adresse). Dans un texte, écrivez un lien comme en Markdown : [retour en haut](#top). Sur le canevas, la marque 🔗 le suit ; Alt+click suit un lien dans un texte.

		Un **bouton** (Interactive ▾) est une étiquette sur une forme qui suit son lien au clic. Clic droit sur un objet → **Copy link to this object**, puis collez-le n'importe où : en bouton ou en texte.
	::lang:es
		Cualquier objeto puede enlazar a algún sitio: selecciónalo y rellena **Link to** en el panel (otro archivo, ${'`'}method.gl${'`'}; un objeto en él, ${'`'}method.gl#results${'`'}; uno aquí, ${'`'}#end${'`'}; una dirección). En un texto, escribe un enlace como en Markdown: [volver arriba](#top). En el lienzo, la marca 🔗 lo sigue; Alt+click sigue un enlace en un texto.

		Un **botón** (Interactive ▾) es una etiqueta sobre una forma que sigue su enlace al hacer clic. Clic derecho en un objeto → **Copy link to this object**, y pégalo donde quieras: como botón o como texto.

.text id:70 style:h2 x:60 y:4480 width:1080 height:70
	## Preview and export
	::lang:fr
		## Aperçu et export
	::lang:es
		## Vista previa y exportación
.text id:71 style:hint x:60 y:4560 width:1080 height:180
	**▶ Preview** (F5) shows the page as exported, without writing anything, at full, tablet or phone width; Esc comes back. **HTML** (bottom left) exports it: **one file** with every page it links to (to send), or **a folder of files** (to put online). **PDF** prints it on A4 sheets, without cutting an object at a sheet's end.

	To tie pages together with a menu, make a **site** (Help → Tutorial: a site).
	::lang:fr
		**▶ Preview** (F5) montre la page telle qu'exportée, sans rien écrire, en pleine largeur, tablette ou téléphone ; Esc pour revenir. **HTML** (en bas à gauche) l'exporte : **un seul fichier** avec toutes les pages liées (à envoyer), ou **un dossier de fichiers** (à mettre en ligne). **PDF** l'imprime sur des feuilles A4, sans couper un objet en fin de feuille.

		Pour relier des pages par un menu, créez un **site** (Help → Tutorial: a site).
	::lang:es
		**▶ Preview** (F5) muestra la página como se exportará, sin escribir nada, a ancho completo, de tableta o de móvil; Esc vuelve. **HTML** (abajo a la izquierda) la exporta: **un solo archivo** con todas las páginas que enlaza (para enviar), o **una carpeta de archivos** (para publicar). **PDF** la imprime en hojas A4, sin cortar ningún objeto al final de una hoja.

		Para unir páginas con un menú, crea un **sitio** (Help → Tutorial: a site).

.text id:90 style:h2 x:60 y:4800 width:1080 height:70
	## In several languages
	::lang:fr
		## En plusieurs langues
	::lang:es
		## En varios idiomas
.text id:91 style:hint x:60 y:4880 width:1080 height:220
	This page is written in English, French and Spanish: change **Language** in the toolbar and it follows. The exported page has the same selector, and opens in the reader's language when it has it. To see where languages are added: **Ctrl+K**, then *languages*.

	**🌐 Translations** (bottom left) lists every text in each language, with what is missing; **Translate** fills a column offline, marked to review.
	::lang:fr
		Cette page est écrite en anglais, français et espagnol : changez **Language** dans la barre d'outils et elle suit. La page exportée a le même sélecteur, et s'ouvre dans la langue du lecteur si elle l'a. Pour voir où ajouter des langues : **Ctrl+K**, puis *languages*.

		**🌐 Translations** (en bas à gauche) liste chaque texte dans chaque langue, avec ce qui manque ; **Translate** remplit une colonne hors ligne, à relire.
	::lang:es
		Esta página está escrita en inglés, francés y español: cambia **Language** en la barra de herramientas y la página cambia. La página exportada tiene el mismo selector, y se abre en el idioma del lector si lo tiene. Para ver dónde se añaden idiomas: **Ctrl+K**, luego *languages*.

		**🌐 Translations** (abajo a la izquierda) lista cada texto en cada idioma, con lo que falta; **Translate** rellena una columna sin conexión, marcada para revisar.

.text id:80 name:end style:h2 x:60 y:5160 width:1080 height:70
	## The end
	::lang:fr
		## La fin
	::lang:es
		## El final
.button id:81 shape:pill x:60 y:5250 width:360 height:90 link:#top fontSize:26 bg:@primary fontColor:#ffffff
	Back to the top ↑
	::lang:fr
		Retour en haut ↑
	::lang:es
		Volver arriba ↑
`;
