plugins {
    id("com.android.application")
}

android {
    namespace = "fr.clartesolutions.explorateurspatial"
    compileSdk = 36

    defaultConfig {
        applicationId = "fr.clartesolutions.explorateurspatial"
        minSdk = 29
        targetSdk = 36
        versionCode = 29
        versionName = "1.22.0"
    }
    // L'explorateur lui-même : site/ est embarqué tel quel, sans copie.
    sourceSets["main"].assets.directories.add("../../site")
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildTypes {
        release {
            // Clé de débogage du poste qui construit ; à remplacer pour diffuser l'application.
            signingConfig = signingConfigs.getByName("debug")
        }
    }
}
