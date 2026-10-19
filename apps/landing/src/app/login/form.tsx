"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button, Input, Label, Tabs, TabsContent, TabsList, TabsTrigger } from "@autiva/ui/components";
import { loginAction, signupAction, type FormState } from "./actions";

const initialState: FormState = {};

export function AuthForm() {
  const [loginState, loginSubmit, loginPending] = useActionState(loginAction, initialState);
  const [signupState, signupSubmit, signupPending] = useActionState(signupAction, initialState);

  return (
    <Tabs defaultValue="login" className="w-full">
      <TabsList className="grid w-full grid-cols-2">
        <TabsTrigger value="login">Iniciar sesión</TabsTrigger>
        <TabsTrigger value="signup">Crear cuenta</TabsTrigger>
      </TabsList>

      <TabsContent value="login">
        <form action={loginSubmit}>
          <div className="space-y-4">
            <div className="grid gap-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" name="email" type="email" placeholder="usuario@concesionario.do" required />
            </div>
            <div className="grid gap-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Contraseña</Label>
                <Link href="/forgot-password" className="text-xs text-muted-foreground transition-colors hover:text-foreground">
                  ¿Olvidaste tu contraseña?
                </Link>
              </div>
              <Input id="password" name="password" type="password" required />
            </div>
            {loginState.error ? <p className="text-sm font-medium text-destructive">{loginState.error}</p> : null}
            <Button type="submit" className="w-full" disabled={loginPending}>
              {loginPending ? "Entrando…" : "Entrar"}
            </Button>
          </div>
        </form>
      </TabsContent>

      <TabsContent value="signup">
        <form action={signupSubmit}>
          <div className="space-y-4">
            <div className="grid gap-2">
              <Label htmlFor="fullName">Nombre completo</Label>
              <Input id="fullName" name="fullName" placeholder="Ana Rodríguez" required />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="email2">Email</Label>
              <Input id="email2" name="email" type="email" placeholder="ana@concesionario.do" required />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="password2">Contraseña</Label>
              <Input id="password2" name="password" type="password" required />
            </div>
            {signupState.error ? <p className="text-sm font-medium text-destructive">{signupState.error}</p> : null}
            {signupState.success ? <p className="text-sm font-medium text-emerald-600">{signupState.success}</p> : null}
            <Button type="submit" className="w-full" disabled={signupPending}>
              {signupPending ? "Creando…" : "Crear cuenta"}
            </Button>
          </div>
        </form>
      </TabsContent>
    </Tabs>
  );
}
