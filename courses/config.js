// Réglages de l'appli. Modifie ici (ne mets JAMAIS le jeton GitHub dans ce fichier).
window.CONFIG = {
  titre: 'Réveillon & Courses',

  // Dépôt GitHub qui héberge l'appli ET le fichier de données partagé
  owner: 'pattetra',
  repo: 'courses',
  branch: 'main',
  path: 'data.json',      // créé automatiquement à la première modification

  pollSeconds: 30,        // fréquence de rafraîchissement automatique

  // Sections de l'onglet Réveillon (ordre d'affichage)
  sectionsReveillon: ['Apéritif', 'Entrées', 'Plat', 'Desserts', 'Épicerie & divers'],

  // Rayons de l'onglet Courses (ordre d'affichage)
  rayons: [
    'Fruits & légumes',
    'Boucherie & poissonnerie',
    'Crèmerie',
    'Épicerie',
    'Boissons',
    'Surgelés',
    'Maison & hygiène',
    'Autre'
  ]
};
