// Sorties hors du dossier synchronisé.
allprojects {
    layout.buildDirectory.set(file("${System.getProperty("user.home")}/.builds/ExplorateurSpatial/android/${project.name}"))
}
