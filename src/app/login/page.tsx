"use client";
import {Suspense} from "react";
import {LoginForm} from "@/components/auth/login-form";
import { AuthPageLoading } from "@/components/auth/auth-page-shell";
export default function LoginPage(){return <Suspense fallback={<AuthPageLoading />}><LoginForm/></Suspense>;}
