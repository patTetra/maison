// Liste de départ (PDF « Liste de courses — Réveillon, 9 personnes »).
// ⚠ Ne pas réordonner ni supprimer de lignes : les identifiants (rv001…) dépendent de l'ordre.
// Pour ajouter un article, mets-le à la FIN (ou ajoute-le directement dans l'appli).
window.SEED = (function () {
  const items = [];
  let n = 0;
  const add = (cat, name, qty) => items.push({
    id: 'rv' + String(++n).padStart(3, '0'),
    name, qty: qty || '', list: 'reveillon', cat,
    status: 'achat', by: '', ts: 0
  });

  const A = 'Apéritif';
  add(A, 'Mini-feuilletés', '18 (ou 2 pâtes + 6 saucisses cocktail)');
  add(A, 'Gougères', '190 ml eau, 60 g beurre, 115 g farine, 3 œufs, 90 g fromage râpé');
  add(A, 'Petits toasts', '9–12');
  add(A, 'Saumon fumé (apéro)', '120–150 g');
  add(A, 'Fromage frais', '80–100 g');
  add(A, 'Avocats', '2–3');
  add(A, 'Crevettes décortiquées', '250–300 g');
  add(A, 'Citrons (apéro/saumon)', '2');
  add(A, 'Tomates cerises', '9');
  add(A, 'Mini-mozzarellas', '9 (ou 1–2 boules)');
  add(A, 'Basilic', '');
  add(A, 'Olives', 'petit pot');
  add(A, 'Noix / pistaches', 'petit sachet');
  add(A, 'Chips', '1 paquet');

  const E = 'Entrées';
  add(E, 'Foie gras', '400–450 g');
  add(E, 'Pain brioché', '1');
  add(E, 'Chutney de figues ou confit d’oignons', '');
  add(E, 'Saumon fumé (entrée)', '400–450 g');
  add(E, 'Blinis', '18');
  add(E, 'Crème fraîche épaisse', '20 cl');
  add(E, 'Aneth', '');
  add(E, 'Charcuterie (jambon cru, rosette, chorizo)', '250–300 g');
  add(E, 'Cornichons', '');

  const P = 'Plat';
  add(P, 'Bœuf', '1,8–2 kg');
  add(P, 'Pâte feuilletée', '2 rouleaux (3 si pièce large)');
  add(P, 'Œuf (dorure)', '1 (+1 si gougères)');
  add(P, 'Moutarde (facultatif)', '');
  add(P, 'Champignons (duxelles)', '550–650 g');
  add(P, 'Échalotes (duxelles)', '2');
  add(P, 'Persil', '');
  add(P, 'Pommes duchesse', '2–2,3 kg');
  add(P, 'Champignons (sauce)', '400–450 g');
  add(P, 'Échalotes (sauce)', '1–2');
  add(P, 'Beurre', '25 g');
  add(P, 'Crème', '30 cl');
  add(P, 'Fond de veau / bouillon', '15 cl');
  add(P, 'Légumes (facultatif)', '1–1,2 kg');

  const D = 'Desserts';
  add(D, 'Bûche glacée', '1 (6–8 parts)');
  add(D, 'Mascarpone', '250 g');
  add(D, 'Crème liquide entière', '30 cl');
  add(D, 'Sucre', '80–100 g');
  add(D, 'Citrons (dessert)', '1–2');
  add(D, 'Lemon curd', '150–200 g');
  add(D, 'Biscuits à la cuillère', '1 paquet (environ 24)');
  add(D, 'Sucre pour sirop', '40–50 g');
  add(D, 'Décoration (facultatif)', '');
  add(D, 'Café', '');
  add(D, 'Chocolats / gourmandises', '');

  const X = 'Épicerie & divers';
  add(X, 'Sel, poivre, muscade', '');
  add(X, 'Huile d’olive', '');
  add(X, 'Papier cuisson / film alimentaire', '');
  add(X, 'Piques et petites verrines', '');
  add(X, 'Serviettes', '');
  add(X, 'Glaçons', '');
  add(X, 'Boissons', '');

  return { v: 1, items: items, lists: [] };
})();
