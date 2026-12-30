// ============================================================
// types/slides/tutorial.js — The tutorial presentation (Help → Tutorial
// presentation, or 🎓 on the start screen): a project of a few slides
// that teaches by doing — each slide says what to try on itself. It is
// written in the .gl format, so it is also an example of it (Ctrl+E
// shows it). It opens in a tab of its own and is not saved anywhere; in
// the app it gets a temporary folder with a sample CSV (runs.csv), which
// the "Try it" slide names (SAMPLE_FOLDER, filled in by its editor's tutorial part: editor/index.js) so
// it can be dropped on the slide.
// ============================================================

export const TUTORIAL_GL = String.raw`# GluonSlides tutorial
.project {GluonSlides tutorial} glversion:5 width:1920 height:1080 grid:20 nextid:200
.version {lang} label:Language values:en,fr,es
.style.text {title} fontSize:64 fontColor:@primary textAlign:left verticalAlign:center
.style.text {hint} fontSize:30 fontColor:@muted textAlign:left verticalAlign:top

.function {badge} width:400 height:160
	caption=Badge color=#dbeafe:
	.shape name:frame x:0 y:0 width:400 height:160 radius:24 bg:.color borderCol:@primary borderWidth:3
	.text name:label x:0 y:0 width:400 height:160 fontSize:44 textAlign:center verticalAlign:center
		\.caption

.master {Tutorial} id:1
.shape id:2 x:0 y:1040 width:1920 height:40 bg:@light
.text id:3 x:1500 y:1040 width:380 height:40 fontSize:22 fontColor:@muted textAlign:right verticalAlign:center
	\slidenumber / \totalslides
.text id:4 x:40 y:1040 width:1000 height:40 fontSize:22 fontColor:@muted textAlign:left verticalAlign:center
	\presentationtitle · \slidetitle

.slide {Welcome} id:10 master:none
	::lang:fr {Bienvenue}
	::lang:es {Bienvenida}
.text id:11 x:160 y:300 width:1600 height:160 fontSize:96 fontColor:@primary textAlign:center verticalAlign:center
	Welcome to **GluonSlides**
	::lang:fr
		Bienvenue dans **GluonSlides**
	::lang:es
		Bienvenido a **GluonSlides**
.text id:12 x:260 y:500 width:1400 height:260 fontSize:36 fontColor:@dark textAlign:center verticalAlign:top
	Each slide of this tutorial says what to try, on the slide itself.
	Change anything: this presentation is not saved.

	Next slide: **↓**, or click it in the list on the left.
	::lang:fr
		Chaque diapositive de ce tutoriel indique quoi essayer, sur la diapositive elle-même.
		Modifiez ce que vous voulez : cette présentation n'est pas enregistrée.

		Diapositive suivante : **↓**, ou cliquez dessus dans la liste à gauche.
	::lang:es
		Cada diapositiva de este tutorial dice qué probar, en la propia diapositiva.
		Cambia lo que quieras: esta presentación no se guarda.

		Siguiente diapositiva: **↓**, o haz clic en ella en la lista de la izquierda.

.slide {Text} id:20
	::lang:fr {Texte}
	::lang:es {Texto}
.text id:21 style:title x:100 y:60 width:1700 height:120
	Text: Markdown, math and LaTeX
	::lang:fr
		Texte : Markdown, maths et LaTeX
	::lang:es
		Texto: Markdown, matemáticas y LaTeX
.text id:22 x:100 y:220 width:1100 height:560 fontSize:36 textAlign:left verticalAlign:top bg:@light
	**Double-click this text** to write in it. Click outside (or Esc) when done.

	- Markdown: **bold**, *italic*, lists
	- Math: $e^{i\pi} + 1 = 0$ and $$\int_0^1 x^2\,dx = \tfrac13$$
	- LaTeX commands: \textcolor{@accent}{coloured}, \highlight{yellow}{marked}, \underline{underlined}
	::lang:fr
		**Double-cliquez sur ce texte** pour y écrire. Cliquez à l'extérieur (ou Esc) quand vous avez fini.

		- Markdown : **gras**, *italique*, listes
		- Maths : $e^{i\pi} + 1 = 0$ et $$\int_0^1 x^2\,dx = \tfrac13$$
		- Commandes LaTeX : \textcolor{@accent}{en couleur}, \highlight{yellow}{surligné}, \underline{souligné}
	::lang:es
		**Haz doble clic en este texto** para escribir en él. Haz clic fuera (o Esc) cuando termines.

		- Markdown: **negrita**, *cursiva*, listas
		- Matemáticas: $e^{i\pi} + 1 = 0$ y $$\int_0^1 x^2\,dx = \tfrac13$$
		- Comandos LaTeX: \textcolor{@accent}{en color}, \highlight{yellow}{resaltado}, \underline{subrayado}
.text id:23 style:hint x:1260 y:220 width:560 height:600
	While writing, **double-click a word** (or select some): a small bar offers bold, italic, colours and highlights.

	Typing \ suggests commands; your own macros go in *Edit LaTeX Macros…* (bottom left).
	::lang:fr
		En écrivant, **double-cliquez sur un mot** (ou sélectionnez-en plusieurs) : une petite barre propose gras, italique, couleurs et surlignage.

		Taper \ suggère des commandes ; vos propres macros vont dans *Edit LaTeX Macros…* (en bas à gauche).
	::lang:es
		Mientras escribes, **haz doble clic en una palabra** (o selecciona varias): una pequeña barra ofrece negrita, cursiva, colores y resaltados.

		Al escribir \ se sugieren comandos; tus propias macros van en *Edit LaTeX Macros…* (abajo a la izquierda).

.slide {Objects} id:30
	::lang:fr {Objets}
	::lang:es {Objetos}
.text id:31 style:title x:100 y:60 width:1700 height:120
	Shapes, lines and connectors
	::lang:fr
		Formes, lignes et connecteurs
	::lang:es
		Formas, líneas y conectores
.group id:37 x:200 y:380 width:360 height:200 frameWidth:360 frameHeight:200
	.shape id:32 name:Data x:0 y:0 width:360 height:200 bg:#dbeafe borderCol:@primary borderWidth:3 radius:20
	.text id:33 x:0 y:0 width:360 height:200 fontSize:40 textAlign:center verticalAlign:center
		Data
		::lang:fr
			Données
		::lang:es
			Datos
.group id:38 x:1000 y:300 width:380 height:240 frameWidth:380 frameHeight:240
	.shape id:34 name:Model kind:ellipse x:0 y:0 width:380 height:240 bg:#fef3c7 borderCol:@accent borderWidth:3
	.text id:39 x:0 y:0 width:380 height:240 fontSize:40 textAlign:center verticalAlign:center
		Model
		::lang:fr
			Modèle
		::lang:es
			Modelo
.path id:35 from:{Data}@right to:{Model}@left route:curved end:arrow stroke:@dark strokeWidth:5 x:560 y:420 width:440 height:60
	0 1
	1 0
.text id:36 style:hint x:200 y:680 width:1500 height:300
	**Drag the shapes**: the arrow follows them. The round handle above a selected object turns it.
	Draw lines and arrows from **Lines & curves**: start or end one on a shape and it attaches.
	Select several (drag a box around them), then **Ctrl+G** groups them; the panel on the right aligns them.
	::lang:fr
		**Faites glisser les formes** : la flèche les suit. La poignée ronde au-dessus d'un objet sélectionné le fait pivoter.
		Tracez des lignes et des flèches depuis **Lines & curves** : commencez-en ou terminez-en une sur une forme et elle s'y attache.
		Sélectionnez-en plusieurs (tracez un cadre autour), puis **Ctrl+G** les groupe ; le panneau de droite les aligne.
	::lang:es
		**Arrastra las formas**: la flecha las sigue. El tirador redondo sobre un objeto seleccionado lo gira.
		Dibuja líneas y flechas desde **Lines & curves**: empieza o termina una en una forma y se engancha a ella.
		Selecciona varias (arrastra un recuadro a su alrededor) y **Ctrl+G** las agrupa; el panel de la derecha las alinea.

.slide {Builds} id:40
	::lang:fr {Étape par étape}
	::lang:es {Paso a paso}
.notes
	Speaker notes go here: with nothing selected, the panel on the right shows them.
	The presenter view (🗒 in the toolbar) shows them with the next slide and a timer.
	::lang:fr
		Les notes de l'orateur vont ici : sans rien de sélectionné, le panneau de droite les affiche.
		La vue présentateur (🗒 dans la barre d'outils) les montre avec la diapositive suivante et un chronomètre.
	::lang:es
		Las notas del orador van aquí: sin nada seleccionado, el panel de la derecha las muestra.
		La vista del presentador (🗒 en la barra de herramientas) las muestra con la siguiente diapositiva y un cronómetro.
.text id:41 style:title x:100 y:60 width:1700 height:120
	Builds: one thing at a time
	::lang:fr
		Étape par étape : une chose à la fois
	::lang:es
		Paso a paso: una cosa a la vez
.text id:42 x:100 y:240 width:1100 height:90 fontSize:40 textAlign:left
	First this,
	::lang:fr
		D'abord ceci,
	::lang:es
		Primero esto,
.text id:43 step:2 x:100 y:340 width:1100 height:90 fontSize:40 textAlign:left
	then this, on the first click,
	::lang:fr
		puis ceci, au premier clic,
	::lang:es
		luego esto, con el primer clic,
.text id:44 step:3 x:100 y:440 width:1100 height:90 fontSize:40 textAlign:left fontColor:@primary
	and this on the second.
	::lang:fr
		et ceci au second.
	::lang:es
		y esto con el segundo.
.text id:45 step:2 until:2 x:1300 y:300 width:500 height:200 fontSize:36 textAlign:center verticalAlign:center bg:#fee2e2
	Only at step 2
	::lang:fr
		Seulement à l'étape 2
	::lang:es
		Solo en el paso 2
.text id:46 style:hint x:100 y:640 width:1700 height:360
	Select a text: **Appears at step** in the panel sets its click; **Disappears after step** removes it again (the red box).
	The **step bar** in the toolbar shows the slide at one step (← / → with nothing selected), the other steps' objects faint. Press **▶ Present** (top right) and click through; Esc comes back.
	::lang:fr
		Sélectionnez un texte : **Appears at step** dans le panneau fixe son clic ; **Disappears after step** le retire ensuite (la boîte rouge).
		La **barre des étapes** dans la barre d'outils montre la diapositive à une étape (← / → sans rien sélectionner), les objets des autres étapes estompés. Appuyez sur **▶ Present** (en haut à droite) et cliquez pour avancer ; Esc vous ramène.
	::lang:es
		Selecciona un texto: **Appears at step** en el panel fija su clic; **Disappears after step** lo vuelve a quitar (el recuadro rojo).
		La **barra de pasos** en la barra de herramientas muestra la diapositiva en un paso (← / → sin nada seleccionado), los objetos de los otros pasos atenuados. Pulsa **▶ Present** (arriba a la derecha) y avanza con clics; Esc te devuelve.

.slide {Columns and tables} id:50
	::lang:fr {Colonnes et tableaux}
	::lang:es {Columnas y tablas}
.text id:51 style:title x:100 y:60 width:1700 height:120
	Columns and tables
	::lang:fr
		Colonnes et tableaux
	::lang:es
		Columnas y tablas
.columns id:52 x:100 y:220 width:1720 height:300 fontSize:32 gap:60 divider:line
	.column width:50
	Text in **columns**: double-click one to edit it, **Tab** goes to the next. Drag the divider to change the widths.
	.column width:50
	They come from the **▾** next to **Text** in the toolbar, with tables (drawn, from a CSV file, or pasted from a spreadsheet).
	::lang:fr
		.column
		Du texte en **colonnes** : double-cliquez sur l'une pour la modifier, **Tab** passe à la suivante. Faites glisser le séparateur pour changer les largeurs.
		.column
		Elles viennent du **▾** à côté de **Text** dans la barre d'outils, avec les tableaux (dessinés, depuis un fichier CSV, ou collés depuis un tableur).
	::lang:es
		.column
		Texto en **columnas**: haz doble clic en una para editarla, **Tab** pasa a la siguiente. Arrastra el divisor para cambiar los anchos.
		.column
		Vienen del **▾** junto a **Text** en la barra de herramientas, con las tablas (dibujadas, desde un archivo CSV o pegadas desde una hoja de cálculo).
.table id:53 x:100 y:580 width:1100 height:300 fontSize:30 header:yes borders:horizontal stripes:yes
	| Method | Steps | Error |
	| Gradient | 120 | 0.012 |
	| Natural gradient | 35 | 0.004 |
	::lang:fr
		| Méthode | Étapes | Erreur |
		| Gradient | 120 | 0,012 |
		| Gradient naturel | 35 | 0,004 |
	::lang:es
		| Método | Pasos | Error |
		| Gradiente | 120 | 0,012 |
		| Gradiente natural | 35 | 0,004 |
.text id:54 style:hint x:1260 y:580 width:560 height:400
	Click a cell, then style its row or column in the panel. Double-click to edit. **Drop a CSV** on the window: it asks for a table, a plot or a choice, linked to the file.
	::lang:fr
		Cliquez sur une cellule, puis mettez en forme sa ligne ou sa colonne dans le panneau. Double-cliquez pour modifier. **Déposez un CSV** sur la fenêtre : il propose un tableau, un graphique ou un choix, liés au fichier.
	::lang:es
		Haz clic en una celda y da estilo a su fila o columna en el panel. Doble clic para editar. **Suelta un CSV** en la ventana: te ofrece una tabla, un gráfico o una selección, vinculados al archivo.

.slide {Interactive} id:100
	::lang:fr {Interactif}
	::lang:es {Interactivo}
.text id:101 style:title x:100 y:60 width:1700 height:130
	Plots that move: $\mu = .mu[%.1f]$, $\sigma = .sigma[%.1f]$
	::lang:fr
		Des graphiques qui bougent : $\mu = .mu[%.1f]$, $\sigma = .sigma[%.1f]$
	::lang:es
		Gráficos que se mueven: $\mu = .mu[%.1f]$, $\sigma = .sigma[%.1f]$
.plot id:102 x:80 y:190 width:1100 height:640 lang:python xmin:-6 xmax:6 ymin:0 ymax:0.85 xlabel:"$x$" fontSize:26
	.hist samples:2000 bins:48 density:yes from:-6 to:6 color:@muted opacity:0.35 label:"2000 samples"
	y = normal(mu, sigma)
	.curve color:@primary width:5 label:"$\mathcal{N}(\mu, \sigma^2)$"
	y = exp(-(x - mu)**2 / (2*sigma**2)) / sqrt(2*pi*sigma**2)
	.vline x:mu color:@primary label:"μ"
	.curve color:@muted dash:dashed label:"$\mathcal{N}(0, 1)$" lang:latex
	\frac{1}{\sqrt{2\pi}} e^{-x^2/2}
.slider id:103 x:120 y:870 width:520 height:70 var:mu min:-3 max:3 increment:0.1 value:0 label:"$\mu$" format:%.1f fontSize:30
.slider id:104 x:680 y:870 width:520 height:70 var:sigma min:0.5 max:3 increment:0.1 value:1 label:"$\sigma$" format:%.1f fontSize:30
.text id:105 style:hint x:1260 y:200 width:580 height:760
	**Click a slider, then drag it**: the curve and the numbers in the title follow, here, while presenting and in the exported HTML. (A first click selects it; **Shift**+drag moves it.)

	Select the plot: its layers (a histogram of samples, curves, a line at μ) are in the panel, in **Python** or **LaTeX**; **＋ Layer** adds areas, data, bars, heatmaps… ${'`'}.name${'`'} shows a variable in any text (typing a dot after a space lists them).

	Values can also come from your results: *Project settings → Variables* links a JSON or CSV file your script writes.

	**Plots ▾** in the toolbar adds plots; **Interactive ▾** sliders, checkboxes, number and text boxes, choices and animations. A CSV of results dropped on the slide becomes a plot, with a choice to pick the column or the run while presenting.
	::lang:fr
		**Cliquez sur un curseur, puis faites-le glisser** : la courbe et les nombres du titre suivent, ici, pendant la présentation et dans le HTML exporté. (Un premier clic le sélectionne ; **Shift**+glisser le déplace.)

		Sélectionnez le graphique : ses couches (un histogramme d'échantillons, des courbes, une ligne en μ) sont dans le panneau, en **Python** ou **LaTeX** ; **＋ Layer** ajoute des aires, des données, des barres, des cartes de chaleur… ${'`'}.name${'`'} affiche une variable dans n'importe quel texte (taper un point après une espace les liste).

		Les valeurs peuvent aussi venir de vos résultats : *Project settings → Variables* relie un fichier JSON ou CSV écrit par votre script.

		**Plots ▾** dans la barre d'outils ajoute des graphiques ; **Interactive ▾** des curseurs, cases à cocher, champs numériques et de texte, choix et animations. Un CSV de résultats déposé sur la diapositive devient un graphique, avec un choix pour sélectionner la colonne ou l'essai pendant la présentation.
	::lang:es
		**Haz clic en un deslizador y luego arrástralo**: la curva y los números del título lo siguen, aquí, al presentar y en el HTML exportado. (Un primer clic lo selecciona; **Shift**+arrastrar lo mueve.)

		Selecciona el gráfico: sus capas (un histograma de muestras, curvas, una línea en μ) están en el panel, en **Python** o **LaTeX**; **＋ Layer** añade áreas, datos, barras, mapas de calor… ${'`'}.name${'`'} muestra una variable en cualquier texto (al escribir un punto después de un espacio se listan).

		Los valores también pueden venir de tus resultados: *Project settings → Variables* vincula un archivo JSON o CSV que escribe tu script.

		**Plots ▾** en la barra de herramientas añade gráficos; **Interactive ▾**, deslizadores, casillas, cuadros de número y de texto, selecciones y animaciones. Un CSV de resultados soltado en la diapositiva se convierte en un gráfico, con una selección para elegir la columna o la ejecución al presentar.

.slide {Your data} id:110
	::lang:fr {Vos données}
	::lang:es {Tus datos}
.text id:111 style:title x:100 y:60 width:1700 height:120
	Your data, straight in
	::lang:fr
		Vos données, directement
	::lang:es
		Tus datos, directamente
.plot id:112 x:80 y:190 width:1080 height:660 lang:python xlabel:step ylabel:loss legend:no fontSize:26
	.line group:run colors:runcol show:"=runcol.shown" width:4
	run, step, loss
	adam, 1, 0.755
	adam, 2, 0.547
	adam, 3, 0.400
	adam, 4, 0.297
	adam, 5, 0.224
	adam, 6, 0.172
	adam, 7, 0.136
	adam, 8, 0.111
	adam, 9, 0.093
	adam, 10, 0.080
	sgd, 1, 1.083
	sgd, 2, 0.939
	sgd, 3, 0.815
	sgd, 4, 0.709
	sgd, 5, 0.617
	sgd, 6, 0.538
	sgd, 7, 0.470
	sgd, 8, 0.411
	sgd, 9, 0.361
	sgd, 10, 0.318
	ngd, 1, 0.596
	ngd, 2, 0.381
	ngd, 3, 0.251
	ngd, 4, 0.172
	ngd, 5, 0.124
	ngd, 6, 0.095
	ngd, 7, 0.077
	ngd, 8, 0.066
	ngd, 9, 0.060
	ngd, 10, 0.056
.colorkey id:113 var:runcol keys:"adam, sgd, ngd" label:Runs x:1200 y:200 width:300 height:200 fontSize:30
	::lang:fr label:Essais
	::lang:es label:Ejecuciones
.text id:114 style:hint x:1200 y:430 width:640 height:580
	**Drop a CSV of results** on a slide: it asks for a table, a plot (one line per column, or one per run, like here) or a choice. It stays linked: rerun your script and the slide follows.

	The legend is a **colour key**: click it, then click a run to hide it. Each run keeps its colour in every plot.

	**Next slide:** try it with a file.
	::lang:fr
		**Déposez un CSV de résultats** sur une diapositive : il propose un tableau, un graphique (une ligne par colonne, ou une par essai, comme ici) ou un choix. Il reste lié : relancez votre script et la diapositive suit.

		La légende est une **clé de couleurs** : cliquez dessus, puis sur un essai pour le masquer. Chaque essai garde sa couleur dans tous les graphiques.

		**Diapositive suivante :** essayez avec un fichier.
	::lang:es
		**Suelta un CSV de resultados** en una diapositiva: te ofrece una tabla, un gráfico (una línea por columna, o una por ejecución, como aquí) o una selección. Queda vinculado: vuelve a ejecutar tu script y la diapositiva lo sigue.

		La leyenda es una **clave de colores**: haz clic en ella y luego en una ejecución para ocultarla. Cada ejecución conserva su color en todos los gráficos.

		**Siguiente diapositiva:** pruébalo con un archivo.

.slide {Try it: drop a file} id:115
	::lang:fr {Essayez : déposez un fichier}
	::lang:es {Pruébalo: suelta un archivo}
.text id:116 style:title x:100 y:60 width:1700 height:120
	Try it: drop a CSV file here
	::lang:fr
		Essayez : déposez un fichier CSV ici
	::lang:es
		Pruébalo: suelta aquí un archivo CSV
.text id:117 style:hint x:100 y:220 width:1600 height:400
	Drag a **CSV** file onto this slide and see what it can become: a table, a plot, a choice.

	No file at hand? The tutorial made one for you, **runs.csv** (the losses of three runs), in:

	SAMPLE_FOLDER

	Open that folder in your file manager and drag the file here.
	::lang:fr
		Faites glisser un fichier **CSV** sur cette diapositive et voyez ce qu'il peut devenir : un tableau, un graphique, un choix.

		Pas de fichier sous la main ? Le tutoriel en a créé un pour vous, **runs.csv** (les pertes de trois essais), dans :

		SAMPLE_FOLDER

		Ouvrez ce dossier dans votre gestionnaire de fichiers et faites glisser le fichier ici.
	::lang:es
		Arrastra un archivo **CSV** a esta diapositiva y mira en qué puede convertirse: una tabla, un gráfico, una selección.

		¿No tienes ningún archivo a mano? El tutorial ha creado uno para ti, **runs.csv** (las pérdidas de tres ejecuciones), en:

		SAMPLE_FOLDER

		Abre esa carpeta en tu gestor de archivos y arrastra el archivo aquí.

.slide {Things that follow} id:120
	::lang:fr {Ce qui suit une variable}
	::lang:es {Lo que sigue a una variable}
.text id:121 style:title x:100 y:60 width:1700 height:120
	Things that follow a variable
	::lang:fr
		Des objets qui suivent une variable
	::lang:es
		Objetos que siguen a una variable
.shape id:124 name:Mover x:"=150 + 650*t" y:260 width:240 height:160 radius:20 bg:"=cmap(t, 0, 1, 'viridis')" visible:"=show_box"
.shape id:125 name:Target x:900 y:560 width:240 height:160 radius:20 bg:@light borderCol:@primary borderWidth:3
.path id:126 from:{Mover}@auto to:{Target}@left route:curved end:arrow stroke:@dark strokeWidth:5 x:390 y:340 width:510 height:300
	0 0
	1 1
.slider id:122 x:120 y:880 width:620 height:70 var:t min:0 max:1 increment:0.01 value:0.3 label:"$t$" format:%.2f fontSize:30
.checkbox id:123 x:800 y:880 width:420 height:70 var:show_box value:yes label:"Show the box" fontSize:30
	::lang:fr label:"Afficher la boîte"
	::lang:es label:"Mostrar el recuadro"
.text id:127 style:hint x:1300 y:200 width:540 height:800
	**Click the slider, then drag it**: the box moves and changes colour (${'`'}x:"=150 + 650*t"${'`'}, ${'`'}bg:"=cmap(t, 0, 1)"${'`'}), and the arrow follows it. Untick the checkbox: the box hides, and its arrow.

	**Right-click any object → Follow a variable…** to make one of its settings follow a variable: position, size, opacity, colour, visibility.

	An **animation** (*Interactive ▾*) moves variables by itself while presenting.
	::lang:fr
		**Cliquez sur le curseur, puis faites-le glisser** : la boîte se déplace et change de couleur (${'`'}x:"=150 + 650*t"${'`'}, ${'`'}bg:"=cmap(t, 0, 1)"${'`'}), et la flèche la suit. Décochez la case : la boîte se cache, et sa flèche aussi.

		**Clic droit sur un objet → Follow a variable…** pour qu'un de ses réglages suive une variable : position, taille, opacité, couleur, visibilité.

		Une **animation** (*Interactive ▾*) fait varier des variables toute seule pendant la présentation.
	::lang:es
		**Haz clic en el deslizador y luego arrástralo**: el recuadro se mueve y cambia de color (${'`'}x:"=150 + 650*t"${'`'}, ${'`'}bg:"=cmap(t, 0, 1)"${'`'}), y la flecha lo sigue. Desmarca la casilla: el recuadro se oculta, y su flecha también.

		**Clic derecho en cualquier objeto → Follow a variable…** para que uno de sus ajustes siga a una variable: posición, tamaño, opacidad, color, visibilidad.

		Una **animación** (*Interactive ▾*) mueve variables por sí sola al presentar.

.slide {Pictures} id:60
	::lang:fr {Images}
	::lang:es {Imágenes}
.text id:61 style:title x:100 y:60 width:1700 height:120
	Pictures
	::lang:fr
		Images
	::lang:es
		Imágenes
.figure id:62 x:100 y:220 width:900 height:600 borderCol:@muted borderWidth:2 borderStyle:dashed
.text id:63 style:hint x:1080 y:220 width:740 height:700
	**Drop an image** (or a PDF figure) from your files onto the dashed box, or click it to choose one.

	A screenshot? **Ctrl+V** pastes it as a picture.

	Pictures are copied into the project's figures/ folder and follow the original file: rerun the script that made a plot and the slide updates.

	A picture of an equation: right-click → *Convert to LaTeX*.
	::lang:fr
		**Déposez une image** (ou une figure PDF) depuis vos fichiers sur le cadre en pointillés, ou cliquez dessus pour en choisir une.

		Une capture d'écran ? **Ctrl+V** la colle comme image.

		Les images sont copiées dans le dossier figures/ du projet et suivent le fichier d'origine : relancez le script qui a produit un graphique et la diapositive se met à jour.

		L'image d'une équation : clic droit → *Convert to LaTeX*.
	::lang:es
		**Suelta una imagen** (o una figura PDF) desde tus archivos en el recuadro discontinuo, o haz clic en él para elegir una.

		¿Una captura de pantalla? **Ctrl+V** la pega como imagen.

		Las imágenes se copian en la carpeta figures/ del proyecto y siguen al archivo original: vuelve a ejecutar el script que generó un gráfico y la diapositiva se actualiza.

		¿Una imagen de una ecuación? Clic derecho → *Convert to LaTeX*.

.slide {Every slide} id:70
	::lang:fr {Toutes les diapositives}
	::lang:es {Todas las diapositivas}
.text id:71 style:title x:100 y:60 width:1700 height:120
	Master slides and fields
	::lang:fr
		Diapositives maîtres et champs
	::lang:es
		Diapositivas maestras y campos
.text id:72 x:100 y:240 width:1700 height:560 fontSize:34 textAlign:left verticalAlign:top
	The bar at the bottom, with the slide number, is on a **master slide**: every slide shows it. With nothing selected, the panel on the right has **Master slide → ✎ Edit**.

	The number is a **field**: a command replaced by its value, here \slidenumber of \totalslides (**double-click this paragraph** to see the commands). Others give the slide's title, its section, the presentation's title, the author, the date, a table of contents. **Fields** in the toolbar adds them where they usually go; typing \ in a text lists them.

	The slides here are grouped in a **section**: see the slide's panel.
	::lang:fr
		La barre du bas, avec le numéro de diapositive, est sur une **diapositive maître** : toutes les diapositives l'affichent. Sans rien de sélectionné, le panneau de droite propose **Master slide → ✎ Edit**.

		Le numéro est un **champ** : une commande remplacée par sa valeur, ici \slidenumber sur \totalslides (**double-cliquez sur ce paragraphe** pour voir les commandes). D'autres donnent le titre de la diapositive, sa section, le titre de la présentation, l'auteur, la date, une table des matières. **Fields** dans la barre d'outils les ajoute là où ils vont d'habitude ; taper \ dans un texte les liste.

		Les diapositives d'ici sont regroupées dans une **section** : voyez le panneau de la diapositive.
	::lang:es
		La barra de abajo, con el número de diapositiva, está en una **diapositiva maestra**: todas las diapositivas la muestran. Sin nada seleccionado, el panel de la derecha tiene **Master slide → ✎ Edit**.

		El número es un **campo**: un comando reemplazado por su valor, aquí \slidenumber de \totalslides (**haz doble clic en este párrafo** para ver los comandos). Otros dan el título de la diapositiva, su sección, el título de la presentación, el autor, la fecha, un índice. **Fields** en la barra de herramientas los añade donde suelen ir; al escribir \ en un texto se listan.

		Las diapositivas de aquí están agrupadas en una **sección**: mira el panel de la diapositiva.

.slide {Layouts} id:130 layout:text-figure split:45
	::lang:fr {Mises en page}
	::lang:es {Diseños}
.text id:131 style:title x:100 y:60 width:1700 height:120
	Layouts: objects that place themselves
	::lang:fr
		Mises en page : des objets qui se placent tout seuls
	::lang:es
		Diseños: objetos que se colocan solos
.text id:132 on:text fontSize:32 textAlign:left verticalAlign:top
	This slide uses a **layout**, *Text, figure on the right*: two fixed **boxes** (the faint dashed ones) place what hangs from them, so nothing here has a position of its own.
	::lang:fr
		Cette diapositive utilise une **mise en page**, *Text, figure on the right* : deux **cadres** fixes (en pointillés pâles) placent ce qui y est accroché, si bien que rien ici n'a de position propre.
	::lang:es
		Esta diapositiva usa un **diseño**, *Text, figure on the right*: dos **recuadros** fijos (los discontinuos tenues) colocan lo que cuelga de ellos, así que nada aquí tiene posición propia.
.text id:133 on:text fontSize:28 fontColor:@muted textAlign:left verticalAlign:top
	- **Drag this text** under the plot: it hangs there. Dropped outside both boxes it is free again (the note brings it back).
	- With nothing selected, the panel on the right shows the **layouts**: pick another, or change *split* to widen the text.
	- **＋ Text** in the toolbar adds a text just under the selected one.
	::lang:fr
		- **Faites glisser ce texte** sous le graphique : il s'y accroche. Déposé hors des deux cadres, il redevient libre (la note le ramène).
		- Sans rien de sélectionné, le panneau de droite montre les **mises en page** : choisissez-en une autre, ou modifiez *split* pour élargir le texte.
		- **＋ Text** dans la barre d'outils ajoute un texte juste sous celui sélectionné.
	::lang:es
		- **Arrastra este texto** bajo el gráfico: se cuelga allí. Soltado fuera de ambos recuadros, vuelve a quedar libre (la nota lo devuelve).
		- Sin nada seleccionado, el panel de la derecha muestra los **diseños**: elige otro, o cambia *split* para ensanchar el texto.
		- **＋ Text** en la barra de herramientas añade un texto justo debajo del seleccionado.
.plot id:134 on:figure ratio:1.3 lang:python xmin:0 xmax:6.3 ymin:-1.2 ymax:1.2 legend:no fontSize:24
	.curve color:@primary width:5
	y = sin(x)

.slide {Rows and columns} id:140
	::lang:fr {Lignes et colonnes}
	::lang:es {Filas y columnas}
.text id:141 style:title x:100 y:60 width:1700 height:120
	Rows and columns: nothing to place by hand
	::lang:fr
		Lignes et colonnes : rien à placer à la main
	::lang:es
		Filas y columnas: nada que colocar a mano
.column id:142 x:100 y:230 width:1720 gap:40
	.row id:147 gap:40 pack:spread
		.shape id:143 width:320 height:220 radius:24 bg:#dbeafe borderCol:@primary borderWidth:3
		.shape id:144 width:220 height:220 kind:ellipse bg:#fef3c7 borderCol:@accent borderWidth:3
		.shape id:145 width:420 height:160 radius:8 bg:#dcfce7 borderCol:#16a34a borderWidth:3
	.text id:146 style:hint
		The dashed boxes are a **column** holding a **row** of three shapes and this text: none of them has a position of its own. A column puts what it holds one under the other, a row side by side, a grid in columns; each is as big as its content (write more here and the column grows).

		- **Select a shape, then ＋ Text**: the text goes right after it, in the row. Select a box (click its empty part) and add something: it goes at its end.
		- **Drag a shape between two others**: the order changes. Drag it out of the boxes: it is free.
		- A box's panel: *Gap*, *Padding*, *Align across*, *Along it*. Draw your own from **Flow** in the toolbar: a column, a row or a grid. A slide whose objects have no position at all flows down by itself, under its title.
		::lang:fr
			Les cadres en pointillés sont une **colonne** qui contient une **rangée** de trois formes et ce texte : aucun n'a de position propre. Une colonne met ce qu'elle contient l'un sous l'autre, une rangée côte à côte, une grille en colonnes ; chacune est aussi grande que son contenu (écrivez plus ici et la colonne grandit).

			- **Sélectionnez une forme, puis ＋ Text** : le texte se met juste après, dans la rangée. Sélectionnez un cadre (cliquez sur sa partie vide) et ajoutez quelque chose : il va à la fin.
			- **Faites glisser une forme entre deux autres** : l'ordre change. Sortez-la des cadres : elle est libre.
			- Le panneau d'un cadre : *Gap*, *Padding*, *Align across*, *Along it*. Tracez les vôtres depuis **Flow** dans la barre d'outils : une colonne, une rangée ou une grille. Une diapositive dont les objets n'ont aucune position se range toute seule, de haut en bas, sous son titre.
		::lang:es
			Los recuadros discontinuos son una **columna** que contiene una **fila** de tres formas y este texto: ninguno tiene posición propia. Una columna pone lo que contiene uno debajo de otro, una fila uno al lado de otro, una cuadrícula en columnas; cada una es tan grande como su contenido (escribe más aquí y la columna crece).

			- **Selecciona una forma y luego ＋ Text**: el texto va justo después, en la fila. Selecciona un recuadro (haz clic en su parte vacía) y añade algo: va al final.
			- **Arrastra una forma entre otras dos**: el orden cambia. Sácala de los recuadros: queda libre.
			- El panel de un recuadro: *Gap*, *Padding*, *Align across*, *Along it*. Dibuja los tuyos desde **Flow** en la barra de herramientas: una columna, una fila o una cuadrícula. Una diapositiva cuyos objetos no tienen posición se ordena sola, de arriba abajo, bajo su título.

.slide {References} id:150
	::lang:fr {Références}
	::lang:es {Referencias}
.text id:151 style:title x:100 y:60 width:1700 height:120
	References: citations and a bibliography
	::lang:fr
		Références : citations et bibliographie
	::lang:es
		Referencias: citas y bibliografía
.text id:152 x:100 y:230 width:1100 height:230 fontSize:34 textAlign:left verticalAlign:top
	Gradient descent goes back to Cauchy \cite{cauchy1847}; natural gradients to Amari \cite{amari1998}, and the Adam optimiser to \citet{kingma2015}.
	::lang:fr
		La descente de gradient remonte à Cauchy \cite{cauchy1847} ; les gradients naturels à Amari \cite{amari1998}, et l'optimiseur Adam à \citet{kingma2015}.
	::lang:es
		El descenso de gradiente se remonta a Cauchy \cite{cauchy1847}; los gradientes naturales, a Amari \cite{amari1998}, y el optimizador Adam, a \citet{kingma2015}.
.text id:153 x:100 y:500 width:1100 height:460 fontSize:24 textAlign:left verticalAlign:top bg:@light
	\printbibliography
.text id:154 style:hint x:1260 y:230 width:580 height:760
	**📚 Bibliography (.bib)** (bottom left) holds the BibTeX entries: paste them from Zotero, Google Scholar, a journal… In a project they are saved as bibliography.bib, next to the .gl file.

	In a text, typing ${'`'}\cite{${'`'} lists the entries. The grey box holds the command that lists what the slides cite (double-click it to see it); a long list continues on the next slides by itself.

	Numbered or author–year: the selector next to the Bibliography button.
	::lang:fr
		**📚 Bibliography (.bib)** (en bas à gauche) contient les entrées BibTeX : collez-les depuis Zotero, Google Scholar, une revue… Dans un projet, elles sont enregistrées dans bibliography.bib, à côté du fichier .gl.

		Dans un texte, taper ${'`'}\cite{${'`'} liste les entrées. La boîte grise contient la commande qui liste ce que citent les diapositives (double-cliquez dessus pour la voir) ; une longue liste continue d'elle-même sur les diapositives suivantes.

		Numérotée ou auteur–année : le sélecteur à côté du bouton Bibliography.
	::lang:es
		**📚 Bibliography (.bib)** (abajo a la izquierda) guarda las entradas BibTeX: pégalas desde Zotero, Google Scholar, una revista… En un proyecto se guardan como bibliography.bib, junto al archivo .gl.

		En un texto, al escribir ${'`'}\cite{${'`'} se listan las entradas. El recuadro gris contiene el comando que lista lo que citan las diapositivas (haz doble clic para verlo); una lista larga continúa sola en las diapositivas siguientes.

		Numérica o autor–año: el selector junto al botón Bibliography.

.slide {Reusable pieces} id:160
	::lang:fr {Éléments réutilisables}
	::lang:es {Piezas reutilizables}
.text id:161 style:title x:100 y:60 width:1700 height:120
	Reusable pieces and libraries
	::lang:fr
		Éléments réutilisables et bibliothèques
	::lang:es
		Piezas reutilizables y bibliotecas
.badge id:162 x:100 y:230 width:400 height:160
.badge id:163 x:560 y:230 width:400 height:160 color:#fef3c7
	Mine
	::frame borderCol:@accent
.text id:164 style:hint x:100 y:440 width:1720 height:560
	The two badges are **instances of a component**: select one, and *Edit definition (all instances)* in its panel changes both. The yellow one gives the component's parameters its own words and colour (its panel's fields); **double-click** one to change anything else in it alone. **Make Component** in the panel turns any selection into a component, and **Components ▾** in the toolbar inserts more.

	Components, drawings and layouts live in **libraries**: .gl files that the project imports, shared by its slides.

	- **macros.gl**: the components you make.
	- **drawings.gl**: big drawings (long freehand strokes, imported logos and outlines): each slide keeps a one-line instance, so the slides stay short to read.
	- **layouts.gl**: the project's own layouts; *My layouts* holds yours for every project.

	**🗂 Project files → Libraries** (bottom left) opens them, as text.
	::lang:fr
		Les deux badges sont des **instances d'un composant** : sélectionnez-en un, et *Edit definition (all instances)* dans son panneau modifie les deux. Le jaune donne aux paramètres du composant ses propres mots et sa couleur (les champs de son panneau) ; **double-cliquez** sur l'un pour y changer seul tout le reste. **Make Component** dans le panneau transforme n'importe quelle sélection en composant, et **Components ▾** dans la barre d'outils en insère d'autres.

		Composants, dessins et mises en page vivent dans des **bibliothèques** : des fichiers .gl que le projet importe, partagés par ses diapositives.

		- **macros.gl** : les composants que vous créez.
		- **drawings.gl** : les grands dessins (longs tracés à main levée, logos et contours importés) : chaque diapositive garde une instance d'une ligne, pour que les diapositives restent courtes à lire.
		- **layouts.gl** : les mises en page propres au projet ; *My layouts* contient les vôtres pour tous les projets.

		**🗂 Project files → Libraries** (en bas à gauche) les ouvre, en texte.
	::lang:es
		Las dos insignias son **instancias de un componente**: selecciona una, y *Edit definition (all instances)* en su panel cambia ambas. La amarilla da a los parámetros del componente sus propias palabras y su color (los campos de su panel); **haz doble clic** en una para cambiar solo en ella todo lo demás. **Make Component** en el panel convierte cualquier selección en un componente, y **Components ▾** en la barra de herramientas inserta más.

		Los componentes, los dibujos y los diseños viven en **bibliotecas**: archivos .gl que el proyecto importa, compartidos por sus diapositivas.

		- **macros.gl**: los componentes que creas.
		- **drawings.gl**: los dibujos grandes (trazos largos a mano alzada, logotipos y contornos importados): cada diapositiva guarda una instancia de una línea, para que las diapositivas sigan siendo cortas de leer.
		- **layouts.gl**: los diseños propios del proyecto; *My layouts* guarda los tuyos para todos los proyectos.

		**🗂 Project files → Libraries** (abajo a la izquierda) las abre, como texto.

.slide {Languages} id:170
	::lang:fr {Langues}
	::lang:es {Idiomas}
.text id:171 style:title x:100 y:60 width:1700 height:120
	One file, several languages
	::lang:fr
		Un fichier, plusieurs langues
	::lang:es
		Un archivo, varios idiomas
.text id:172 x:100 y:230 width:1100 height:330 fontSize:34 textAlign:left verticalAlign:top bg:@light
	This tutorial is written in **English**, **French** and **Spanish**, in one file. Change **Language** in the toolbar (at the top): every slide follows.

	Where languages are added: press **Ctrl+K** and type *languages*, a short tour shows it.
	::lang:fr
		Ce tutoriel est écrit en **anglais**, **français** et **espagnol**, dans un seul fichier. Changez **Language** dans la barre d'outils (en haut) : toutes les diapositives suivent.

		Où ajouter des langues : appuyez sur **Ctrl+K** et tapez *languages*, une courte visite le montre.
	::lang:es
		Este tutorial está escrito en **inglés**, **francés** y **español**, en un solo archivo. Cambia **Language** en la barra de herramientas (arriba): todas las diapositivas lo siguen.

		Dónde se añaden los idiomas: pulsa **Ctrl+K** y escribe *languages*, un breve recorrido te lo muestra.
.text id:173 style:hint x:1260 y:230 width:580 height:760
	Each object keeps its words in each language under its own (Ctrl+E shows them). What you type goes to the language shown; what isn't translated yet shows the default's words.

	**🌐 Translations** (bottom left) lists every text in each language: what is missing, **Translate** (offline, on your computer) for a whole column, ✓ to accept a machine translation, a CSV for a translator.
	::lang:fr
		Chaque objet garde ses mots dans chaque langue sous les siens (Ctrl+E les montre). Ce que vous tapez va dans la langue affichée ; ce qui n'est pas encore traduit montre les mots de la langue par défaut.

		**🌐 Translations** (en bas à gauche) liste chaque texte dans chaque langue : ce qui manque, **Translate** (hors ligne, sur votre ordinateur) pour une colonne entière, ✓ pour accepter une traduction automatique, un CSV pour un traducteur.
	::lang:es
		Cada objeto guarda sus palabras en cada idioma bajo las suyas (Ctrl+E las muestra). Lo que escribes va al idioma mostrado; lo que aún no está traducido muestra las palabras del idioma por defecto.

		**🌐 Translations** (abajo a la izquierda) lista cada texto en cada idioma: lo que falta, **Translate** (sin conexión, en tu ordenador) para una columna entera, ✓ para aceptar una traducción automática, un CSV para un traductor.
.text id:174 style:hint x:100 y:620 width:1100 height:380
	Versions are not only languages: an *audience* (general, expert) can change words, sizes, or hide objects, in *Project settings → Versions*.

	Exported, the HTML keeps a selector (in the reader's language when it has it), or each version can be a file of its own.
	::lang:fr
		Les versions ne sont pas que des langues : un *public* (général, expert) peut changer des mots, des tailles, ou masquer des objets, dans *Project settings → Versions*.

		Exporté, le HTML garde un sélecteur (dans la langue du lecteur quand il l'a), ou chaque version peut être un fichier à part.
	::lang:es
		Las versiones no son solo idiomas: un *público* (general, experto) puede cambiar palabras, tamaños u ocultar objetos, en *Project settings → Versions*.

		Al exportar, el HTML conserva un selector (en el idioma del lector cuando lo tiene), o cada versión puede ser un archivo propio.

.section {The file underneath}
	::lang:fr {Le fichier en dessous}
	::lang:es {El archivo por debajo}

.slide {The .gl file} id:80
	::lang:fr {Le fichier .gl}
	::lang:es {El archivo .gl}
.text id:81 style:title x:100 y:60 width:1700 height:120
	Everything is text: the .gl file
	::lang:fr
		Tout est texte : le fichier .gl
	::lang:es
		Todo es texto: el archivo .gl
.text id:82 x:100 y:240 width:1700 height:440 fontSize:34 textAlign:left verticalAlign:top
	A project is one readable text file, saved as you work. Press **Ctrl+E** (or right-click an object → *Go to Gluon file*) to see it next to the slide: change a number there and the slide follows; move the object and the text follows.

	It works well with git, can be written by a script, and is described in Help → *Gluon format reference*.
	::lang:fr
		Un projet est un seul fichier texte lisible, enregistré au fil de votre travail. Appuyez sur **Ctrl+E** (ou clic droit sur un objet → *Go to Gluon file*) pour le voir à côté de la diapositive : changez-y un nombre et la diapositive suit ; déplacez l'objet et le texte suit.

		Il fonctionne bien avec git, peut être écrit par un script, et est décrit dans Help → *Gluon format reference*.
	::lang:es
		Un proyecto es un único archivo de texto legible, que se guarda mientras trabajas. Pulsa **Ctrl+E** (o clic derecho en un objeto → *Go to Gluon file*) para verlo junto a la diapositiva: cambia allí un número y la diapositiva lo sigue; mueve el objeto y el texto lo sigue.

		Funciona bien con git, puede escribirlo un script y está descrito en Help → *Gluon format reference*.
.text id:83 x:100 y:720 width:1700 height:200 fontSize:28 fontFamily:monospace textAlign:left verticalAlign:top bg:@light
	\\.text id:22 x:100 y:220 width:1100 height:560 fontSize:36
	&nbsp;&nbsp;&nbsp;&nbsp;\*\*Double-click this text\*\* to write in it.

.slide {Next steps} id:90
	::lang:fr {Et ensuite}
	::lang:es {Próximos pasos}
.text id:91 style:title x:100 y:60 width:1700 height:120
	What next
	::lang:fr
		Et ensuite
	::lang:es
		Y ahora, ¿qué?
.text id:92 x:100 y:240 width:1700 height:700 fontSize:34 textAlign:left verticalAlign:top
	- **Start a project**: Back to Home (bottom left) → *Create New Project*, or **📊 Example: results that update** for a project whose slides follow a script's results.
	- **Your files**: 🗂 *Project files* (bottom left) shows the figures and data of a project, what uses each, and cleans up the rest.
	- **Bring a talk you have**: *Import Talk* takes Beamer, Slidev, PowerPoint and PDF, best with the compiled PDF next to it.
	- **Share it**: HTML and PDF export, bottom left.
	- **Make it yours**: *Project settings* for fonts, theme colours and styles.
	- **Help (?)**, top right: the quick tour again, and the keyboard shortcuts (Ctrl+/), which you can change.
	::lang:fr
		- **Commencez un projet** : Back to Home (en bas à gauche) → *Create New Project*, ou **📊 Example: results that update** pour un projet dont les diapositives suivent les résultats d'un script.
		- **Vos fichiers** : 🗂 *Project files* (en bas à gauche) montre les figures et les données d'un projet, ce qui utilise chacune, et nettoie le reste.
		- **Apportez une présentation existante** : *Import Talk* accepte Beamer, Slidev, PowerPoint et PDF, au mieux avec le PDF compilé à côté.
		- **Partagez-la** : export HTML et PDF, en bas à gauche.
		- **Personnalisez-la** : *Project settings* pour les polices, les couleurs du thème et les styles.
		- **Help (?)**, en haut à droite : la visite guidée à nouveau, et les raccourcis clavier (Ctrl+/), que vous pouvez modifier.
	::lang:es
		- **Empieza un proyecto**: Back to Home (abajo a la izquierda) → *Create New Project*, o **📊 Example: results that update** para un proyecto cuyas diapositivas siguen los resultados de un script.
		- **Tus archivos**: 🗂 *Project files* (abajo a la izquierda) muestra las figuras y los datos de un proyecto, qué usa cada uno, y limpia el resto.
		- **Trae una charla que ya tengas**: *Import Talk* admite Beamer, Slidev, PowerPoint y PDF, mejor con el PDF compilado al lado.
		- **Compártela**: exportación a HTML y PDF, abajo a la izquierda.
		- **Hazla tuya**: *Project settings* para fuentes, colores del tema y estilos.
		- **Help (?)**, arriba a la derecha: el recorrido rápido de nuevo y los atajos de teclado (Ctrl+/), que puedes cambiar.
`;

// the tutorial's bibliography (the References slide)
export const TUTORIAL_BIB = `@article{cauchy1847,
  author = {Cauchy, Augustin-Louis},
  title = {Méthode générale pour la résolution des systèmes d'équations simultanées},
  journal = {Comptes rendus de l'Académie des sciences},
  volume = {25},
  pages = {536--538},
  year = {1847}
}

@article{amari1998,
  author = {Amari, Shun-ichi},
  title = {Natural Gradient Works Efficiently in Learning},
  journal = {Neural Computation},
  volume = {10},
  number = {2},
  pages = {251--276},
  year = {1998}
}

@inproceedings{kingma2015,
  author = {Kingma, Diederik P. and Ba, Jimmy},
  title = {Adam: A Method for Stochastic Optimization},
  booktitle = {International Conference on Learning Representations},
  year = {2015}
}
`;

// a sample of results in long format (run, step, loss), for the "Try it" slide
export const TUTORIAL_SAMPLE = `run,step,loss
${['adam', 'sgd', 'ngd'].map((r, k) => Array.from({ length: 15 }, (_, i) => `${r},${i + 1},${((1 + k * 0.2) * Math.exp(-(0.35 - k * 0.1) * (i + 1)) + 0.05).toFixed(4)}`).join('\n')).join('\n')}
`;
