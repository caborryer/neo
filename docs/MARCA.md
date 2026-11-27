# Identidad de marca — neoTRAINING

Fuente: *Manual de imagen neoTRAINING* (por Masif). La app lo aplica así:

| Elemento | Valor | En la app |
| --- | --- | --- |
| Negro | #0A0A0A | `--color-neo-primary`: botones, enlaces, foco, navegación activa; el texto encima va en blanco |
| Negro puro | #000000 | `--color-neo-primary-dark`: hover / presionado |
| Plata | #C0C0C4 | `--color-neo-coral` (acento): fondos y acentos, series secundarias de gráficos; **el texto encima va en negro #0A0A0A**, nunca blanco |
| Plata claro | #F1F1F3 | `--color-neo-pink-light`: chips, resaltados |
| Blanco / fondo | #FFFFFF / #F7F7F8 | `--color-neo-surface` / `--color-neo-background` |
| Borde | #DCDCE0 | `--color-neo-border` |
| Texto atenuado | #5F5F66 | `--color-neo-muted` (contraste ≥ 4,5:1 sobre blanco, AA) |
| Logotipo | neo TRAINING apilado | `apps/web/public/logo-negro.png` sobre fondos claros (`<BrandLogo />`) y `logo-apilado-blanco.png` sobre fondos oscuros |
| Tipografía | Geogrotesque Medium/Bold, titulares en caja alta | `--font-sans` usa Geogrotesque si está disponible y cae a Figtree; `h1` en mayúsculas |

Se mantuvieron fuera de la paleta de marca los colores **funcionales**: verde (éxito), amarillo (advertencia) y rojo (error), porque comunican estado.

## Pendientes
- **Geogrotesque** es de pago: con la licencia, agregar los `.woff2` a `apps/web/public/fonts/` y un `@font-face` en `styles/index.css`. Mientras tanto se usa Figtree (OFL, paquete `@fontsource-variable/figtree`).
- Favicon e íconos: generados a partir del logo apilado (blanco sobre #0A0A0A) en `public/` (favicon, apple-touch-icon, icon-192/512).

## Reglas del manual a respetar
- Área de protección libre alrededor del logo: 4X por cada lado (X = alto de la «n»).
- Tamaño mínimo: alto del logo ≥ 15 % del alto de la pieza, o ancho ≥ 25 % del ancho en formatos horizontales.
- Usos no permitidos: fondos multicolor, cambiar colores, encerrarlo en círculos, deformarlo o recortar la figura geométrica.
- Sobre fondo negro usar `logo-apilado-blanco.png`; sobre fondos claros, `logo-negro.png`. Hoy la app solo lo muestra sobre fondo claro.
- Texto sobre plata siempre en negro #0A0A0A; texto sobre negro en blanco.
