---
theme: default
title: Heat in a rod
---

# Heat in a rod

An example talk to import

---

# The model

- Temperature $u(x,t)$ along the rod
- Diffusion with conductivity $\kappa$
- Fixed temperatures at both ends

$$
\partial_t u = \kappa \, \partial_{xx} u, \qquad u(0,t) = u(1,t) = 0
$$

---
layout: two-cols
---

# Results

<img src="/rod.png" class="w-110" />

::right::

| Mesh | Error |
| --- | --- |
| $h = 0.1$ | $2.1\cdot 10^{-3}$ |
| $h = 0.05$ | $5.3\cdot 10^{-4}$ |
| $h = 0.025$ | $1.3\cdot 10^{-4}$ |

<v-click>

The error falls as $e \propto h^2$.

</v-click>
