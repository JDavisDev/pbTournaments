# R8 rules for release builds. Libraries ship their own rules (Ktor, kotlinx.serialization,
# Supabase, Firebase, Compose); add here only what a release build shows is missing.

# Readable crash stack traces in Play Console (deobfuscated with the bundled mapping file).
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# kotlinx.serialization: keep @Serializable classes' generated serializers and companions.
-keepattributes *Annotation*, InnerClasses, Signature, EnclosingMethod
-keepclassmembers @kotlinx.serialization.Serializable class com.rocketventuresllc.courtside.** {
    *** Companion;
    *** INSTANCE;
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class com.rocketventuresllc.courtside.**$$serializer { *; }
