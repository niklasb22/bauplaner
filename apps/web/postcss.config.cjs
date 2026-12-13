/** Entfernt Schriften, die Bibliotheken von fremden Servern laden wollen (TE-05: nur Wetterabruf). */
const noExternalFonts = {
  postcssPlugin: "no-external-fonts",
  AtRule: {
    "font-face": (rule) => {
      if (/url\(\s*["']?https?:/.test(rule.toString())) rule.remove();
    },
  },
};

module.exports = { plugins: [require("postcss-preset-mantine"), noExternalFonts] };
