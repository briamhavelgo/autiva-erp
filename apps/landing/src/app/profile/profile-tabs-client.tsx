"use client";

import { useState, useTransition, useMemo, useRef, type ChangeEvent } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  User,
  ShieldCheck,
  Palette,
  Camera,
  Trash2,
  Check,
  Loader2,
  Mail,
  Building,
  MapPin,
  Calendar,
  Shield,
  Sun,
  Moon,
  Lock,
  KeyRound,
  Smartphone
} from "lucide-react";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  Avatar,
  AvatarImage,
  AvatarFallback,
  Button,
  Input,
  Label,
  Badge,
  Separator
} from "@autiva/ui/components";
import { toast } from "sonner";
import { createSupabaseBrowserClient } from "@autiva/database/supabase-browser";
import { useTheme } from "@/components/theme-provider";
import {
  updatePersonalDataAction,
  updateAvatarAction,
  requestPasswordResetAction,
  signOutOthersAction
} from "./actions";

const ROLE_LABELS: Record<string, string> = {
  owner: "Propietario",
  admin: "Administrador",
  manager: "Gerente",
  sales: "Ventas",
  finance: "Finanzas",
  service: "Servicio",
  mechanic: "Mecánico",
  viewer: "Visor"
};

interface ProfileTabsClientProps {
  user: {
    id: string;
    email: string | null;
    created_at?: string;
  };
  profile: {
    id: string;
    full_name: string;
    phone?: string | null;
    avatar_url?: string | null;
    role: string;
    created_at?: string;
  } | null;
  dealer: {
    id: string;
    name: string;
    plan: string;
    status: string;
  } | null;
  branch: {
    id: string;
    name: string;
  } | null;
  isSuperAdmin: boolean;
}

export function ProfileTabsClient({
  user,
  profile,
  dealer,
  branch,
  isSuperAdmin
}: ProfileTabsClientProps) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialTab = searchParams.get("tab") || "personal";
  const [activeTab, setActiveTab] = useState(initialTab);

  // Theme
  const { theme, setTheme } = useTheme();

  // Profile data states
  const [fullName, setFullName] = useState(profile?.full_name ?? "");
  const [phone, setPhone] = useState(profile?.phone ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile?.avatar_url ?? null);

  // Loading states
  const [isPending, startTransition] = useTransition();
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [isSigningOutOthers, setIsSigningOutOthers] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const initials = useMemo(() => {
    if (!fullName) return "U";
    const parts = fullName.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "U";
    if (parts.length === 1) return (parts[0] ?? "").slice(0, 2).toUpperCase();
    const first = parts[0] ?? "";
    const last = parts[parts.length - 1] ?? "";
    return `${first[0] ?? ""}${last[0] ?? ""}`.toUpperCase() || "U";
  }, [fullName]);

  const roleLabel = isSuperAdmin
    ? "SuperAdmin Global"
    : profile?.role
    ? ROLE_LABELS[profile.role.toLowerCase()] ?? profile.role
    : "Usuario";

  const formattedDate = useMemo(() => {
    const raw = profile?.created_at || user.created_at;
    if (!raw) return "No disponible";
    try {
      return new Intl.DateTimeFormat("es-DO", {
        day: "numeric",
        month: "long",
        year: "numeric"
      }).format(new Date(raw));
    } catch {
      return raw;
    }
  }, [profile?.created_at, user.created_at]);

  // Handle Tab Change
  const handleTabChange = (val: string) => {
    setActiveTab(val);
    router.replace(`/profile?tab=${val}`, { scroll: false });
  };

  // Handle Personal Info Submit
  const handleSavePersonalInfo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || fullName.trim().length < 2) {
      toast.error("El nombre completo debe tener al menos 2 caracteres.");
      return;
    }

    startTransition(async () => {
      const formData = new FormData();
      formData.set("fullName", fullName);
      formData.set("phone", phone);

      const result = await updatePersonalDataAction({}, formData);
      if (result.error) {
        toast.error(result.error);
      } else if (result.success) {
        toast.success(result.success);
      }
    });
  };

  // Handle Avatar Upload
  const handleAvatarFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 3 * 1024 * 1024) {
      toast.error("La imagen supera el límite máximo de 3 MB.");
      return;
    }

    try {
      setIsUploadingAvatar(true);
      const supabase = createSupabaseBrowserClient();
      const fileExt = file.name.split(".").pop();
      const fileName = `${user.id}/avatar-${Date.now()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(fileName, file, { upsert: true });

      if (uploadError) {
        toast.error(`Error al subir imagen: ${uploadError.message}`);
        return;
      }

      const { data: publicData } = supabase.storage.from("avatars").getPublicUrl(fileName);
      const newUrl = publicData.publicUrl;

      const res = await updateAvatarAction(newUrl);
      if (res.error) {
        toast.error(res.error);
      } else {
        setAvatarUrl(newUrl);
        toast.success(res.success || "Foto de perfil actualizada.");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error inesperado al subir imagen.";
      toast.error(msg);
    } finally {
      setIsUploadingAvatar(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // Handle Avatar Delete
  const handleDeleteAvatar = async () => {
    if (!avatarUrl) return;
    try {
      setIsUploadingAvatar(true);
      const res = await updateAvatarAction(null);
      if (res.error) {
        toast.error(res.error);
      } else {
        setAvatarUrl(null);
        toast.success(res.success || "Foto de perfil eliminada.");
      }
    } catch {
      toast.error("No se pudo eliminar la foto de perfil.");
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  // Handle Password Reset Request
  const handleRequestPasswordReset = async () => {
    try {
      setIsSendingReset(true);
      const res = await requestPasswordResetAction();
      if (res.error) {
        toast.error(res.error);
      } else {
        setResetSent(true);
        toast.success(res.success);
      }
    } catch {
      toast.error("Ocurrió un error al solicitar el restablecimiento.");
    } finally {
      setIsSendingReset(false);
    }
  };

  // Handle Sign Out Others
  const handleSignOutOthers = async () => {
    try {
      setIsSigningOutOthers(true);
      const res = await signOutOthersAction();
      if (res.error) {
        toast.error(res.error);
      } else {
        toast.success(res.success);
      }
    } catch {
      toast.error("Error al cerrar sesiones en otros dispositivos.");
    } finally {
      setIsSigningOutOthers(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      {/* Profile Header Summary */}
      <div className="flex flex-col gap-4 rounded-xl border bg-card p-6 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <div className="relative">
            <Avatar className="h-16 w-16 border-2 border-brand/30 shadow-md">
              {avatarUrl ? (
                <AvatarImage src={avatarUrl} alt={fullName} className="object-cover" />
              ) : null}
              <AvatarFallback className="bg-brand/10 font-display text-xl text-brand">
                {initials}
              </AvatarFallback>
            </Avatar>
            {isUploadingAvatar ? (
              <div className="absolute inset-0 flex items-center justify-center rounded-full bg-background/80">
                <Loader2 className="h-5 w-5 animate-spin text-brand" />
              </div>
            ) : null}
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-bold tracking-tight">{fullName || "Mi Cuenta"}</h1>
            <p className="text-sm text-muted-foreground">{user.email}</p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Badge variant={isSuperAdmin ? "brand" : "secondary"} className="text-xs font-semibold">
                {roleLabel}
              </Badge>
              {dealer?.name ? (
                <Badge variant="outline" className="text-xs text-muted-foreground">
                  {dealer.name}
                </Badge>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {/* Tabs Navigation */}
      <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full space-y-6">
        <TabsList className="grid h-11 w-full grid-cols-3 bg-muted/60 p-1">
          <TabsTrigger value="personal" className="flex items-center gap-2 text-sm font-medium">
            <User className="h-4 w-4" />
            <span className="hidden sm:inline">Datos Personales</span>
            <span className="sm:hidden">Personal</span>
          </TabsTrigger>
          <TabsTrigger value="security" className="flex items-center gap-2 text-sm font-medium">
            <ShieldCheck className="h-4 w-4" />
            <span className="hidden sm:inline">Seguridad & Sesiones</span>
            <span className="sm:hidden">Seguridad</span>
          </TabsTrigger>
          <TabsTrigger value="preferences" className="flex items-center gap-2 text-sm font-medium">
            <Palette className="h-4 w-4" />
            <span className="hidden sm:inline">Preferencias de Tema</span>
            <span className="sm:hidden">Tema</span>
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Datos Personales */}
        <TabsContent value="personal" className="space-y-6">
          {/* Avatar & Personal Form Card */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Información del Perfil</CardTitle>
              <CardDescription>
                Actualiza tu fotografía de perfil, nombre y número telefónico de contacto.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Photo Management */}
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
                <Avatar className="h-20 w-20 border-2 border-border shadow-xs">
                  {avatarUrl ? (
                    <AvatarImage src={avatarUrl} alt={fullName} className="object-cover" />
                  ) : null}
                  <AvatarFallback className="bg-brand/10 font-bold text-2xl text-brand">
                    {initials}
                  </AvatarFallback>
                </Avatar>
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/jpg"
                      className="hidden"
                      onChange={handleAvatarFileChange}
                      disabled={isUploadingAvatar}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploadingAvatar}
                      className="gap-2"
                    >
                      {isUploadingAvatar ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Camera className="h-4 w-4" />
                      )}
                      {avatarUrl ? "Cambiar foto" : "Subir foto"}
                    </Button>
                    {avatarUrl ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleDeleteAvatar}
                        disabled={isUploadingAvatar}
                        className="gap-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                        Eliminar
                      </Button>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Formatos permitidos: JPG, PNG o WebP. Tamaño máximo: 3 MB.
                  </p>
                </div>
              </div>

              <Separator />

              {/* Editable Form */}
              <form id="personal-form" onSubmit={handleSavePersonalInfo} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="fullName">Nombre Completo *</Label>
                    <Input
                      id="fullName"
                      name="fullName"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Ej. Juan Pérez"
                      required
                      disabled={isPending}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="phone">Teléfono de Contacto</Label>
                    <Input
                      id="phone"
                      name="phone"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="Ej. 809-555-0101"
                      disabled={isPending}
                    />
                  </div>
                </div>
              </form>
            </CardContent>
            <CardFooter className="flex justify-end border-t pt-4">
              <Button
                type="submit"
                form="personal-form"
                disabled={isPending || isUploadingAvatar}
                className="gap-2"
              >
                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                Guardar cambios
              </Button>
            </CardFooter>
          </Card>

          {/* Read-Only System Details Card */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Datos de la Cuenta y Concesionario</CardTitle>
              <CardDescription>
                Información del sistema asignada a tu usuario.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex items-start gap-3 rounded-lg border bg-muted/30 p-3">
                  <Mail className="mt-0.5 h-4 w-4 text-muted-foreground" />
                  <div className="space-y-0.5">
                    <p className="text-xs font-medium text-muted-foreground">Correo Electrónico</p>
                    <p className="text-sm font-semibold">{user.email}</p>
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-lg border bg-muted/30 p-3">
                  <Shield className="mt-0.5 h-4 w-4 text-muted-foreground" />
                  <div className="space-y-0.5">
                    <p className="text-xs font-medium text-muted-foreground">Rol en la Plataforma</p>
                    <p className="text-sm font-semibold capitalize">{roleLabel}</p>
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-lg border bg-muted/30 p-3">
                  <Building className="mt-0.5 h-4 w-4 text-muted-foreground" />
                  <div className="space-y-0.5">
                    <p className="text-xs font-medium text-muted-foreground">Concesionario Asignado</p>
                    <p className="text-sm font-semibold">
                      {dealer?.name ? `${dealer.name} (${dealer.plan.toUpperCase()})` : isSuperAdmin ? "Acceso Global SuperAdmin" : "Sin concesionario"}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-lg border bg-muted/30 p-3">
                  <MapPin className="mt-0.5 h-4 w-4 text-muted-foreground" />
                  <div className="space-y-0.5">
                    <p className="text-xs font-medium text-muted-foreground">Sucursal Asignada</p>
                    <p className="text-sm font-semibold">{branch?.name ?? "Principal / General"}</p>
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-lg border bg-muted/30 p-3 sm:col-span-2">
                  <Calendar className="mt-0.5 h-4 w-4 text-muted-foreground" />
                  <div className="space-y-0.5">
                    <p className="text-xs font-medium text-muted-foreground">Fecha de Registro</p>
                    <p className="text-sm font-semibold">{formattedDate}</p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: Seguridad & Sesiones */}
        <TabsContent value="security" className="space-y-6">
          {/* Password Reset via Email */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-brand" />
                <CardTitle className="text-lg">Cambio de Contraseña Seguro</CardTitle>
              </div>
              <CardDescription>
                Por seguridad y verificación de identidad, el cambio de contraseña se realiza mediante un enlace seguro enviado a tu correo registrado.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-lg border border-brand/20 bg-brand/5 p-4 text-sm text-foreground space-y-2">
                <p className="font-semibold text-brand">¿Cómo funciona el cambio de contraseña?</p>
                <p className="text-muted-foreground text-xs leading-relaxed">
                  Al hacer clic en el botón inferior, enviaremos un enlace oficial de Supabase a tu correo electrónico{" "}
                  <strong className="text-foreground font-semibold">{user.email}</strong>. Al abrir el enlace, podrás ingresar tu nueva contraseña de forma cifrada e instantánea.
                </p>
              </div>

              {resetSent ? (
                <div className="flex items-center gap-3 rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-3 text-sm text-emerald-600 dark:text-emerald-400">
                  <Check className="h-5 w-5 shrink-0" />
                  <p>
                    ¡Enlace enviado! Revisa tu bandeja de entrada en <strong>{user.email}</strong> para completar el cambio.
                  </p>
                </div>
              ) : null}
            </CardContent>
            <CardFooter className="border-t pt-4">
              <Button
                type="button"
                onClick={handleRequestPasswordReset}
                disabled={isSendingReset}
                className="gap-2"
              >
                {isSendingReset ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Mail className="h-4 w-4" />
                )}
                Solicitar cambio de contraseña por correo
              </Button>
            </CardFooter>
          </Card>

          {/* Session Management */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Smartphone className="h-5 w-5 text-amber-500" />
                <CardTitle className="text-lg">Sesiones Activas & Dispositivos</CardTitle>
              </div>
              <CardDescription>
                Administra los accesos activos a tu cuenta en otros navegadores y terminales.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-muted-foreground leading-relaxed">
                Si utilizaste una computadora compartida o deseas asegurarte de que ninguna otra sesión permanezca abierta, puedes revocar el acceso en todos los demás dispositivos manteniendo tu sesión actual activa.
              </p>
            </CardContent>
            <CardFooter className="border-t pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={handleSignOutOthers}
                disabled={isSigningOutOthers}
                className="gap-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                {isSigningOutOthers ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Lock className="h-4 w-4" />
                )}
                Cerrar sesión en todos los demás dispositivos
              </Button>
            </CardFooter>
          </Card>
        </TabsContent>

        {/* Tab 3: Preferencias de Tema */}
        <TabsContent value="preferences" className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Palette className="h-5 w-5 text-brand" />
                <CardTitle className="text-lg">Apariencia Visual del Sistema</CardTitle>
              </div>
              <CardDescription>
                Selecciona tu tema preferido para adaptar los contrastes y la luminosidad de la plataforma.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-4 sm:grid-cols-2">
                {/* Claro */}
                <button
                  type="button"
                  onClick={() => setTheme("light")}
                  className={`group relative flex flex-col items-start gap-3 rounded-xl border-2 p-4 text-left transition-all hover:border-brand/60 ${
                    theme === "light"
                      ? "border-brand bg-brand/5 shadow-xs"
                      : "border-border bg-card"
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500/10 text-amber-500">
                      <Sun className="h-5 w-5" />
                    </div>
                    {theme === "light" ? (
                      <div className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-brand-foreground">
                        <Check className="h-3 w-3" />
                      </div>
                    ) : null}
                  </div>
                  <div>
                    <p className="font-semibold text-sm">Modo Claro</p>
                    <p className="text-xs text-muted-foreground">
                      Fondo blanco de alta luminosidad y máximo contraste de lectura diurna.
                    </p>
                  </div>
                </button>

                {/* Oscuro */}
                <button
                  type="button"
                  onClick={() => setTheme("dark")}
                  className={`group relative flex flex-col items-start gap-3 rounded-xl border-2 p-4 text-left transition-all hover:border-brand/60 ${
                    theme === "dark"
                      ? "border-brand bg-brand/5 shadow-xs"
                      : "border-border bg-card"
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand/10 text-brand">
                      <Moon className="h-5 w-5" />
                    </div>
                    {theme === "dark" ? (
                      <div className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-brand-foreground">
                        <Check className="h-3 w-3" />
                      </div>
                    ) : null}
                  </div>
                  <div>
                    <p className="font-semibold text-sm">Modo Oscuro</p>
                    <p className="text-xs text-muted-foreground">
                      Fondo oscuro y descansado para menor fatiga visual en entornos de baja luz.
                    </p>
                  </div>
                </button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
