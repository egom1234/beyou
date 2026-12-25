import { seedStatements } from "../src/db/seed-data";
import { runSql } from "./d1";

const remote = process.argv.includes("--remote");
runSql(seedStatements().join("\n"), remote);
console.log(`Datos iniciales cargados (${remote ? "producción" : "local"}). Lo ya existente no se ha modificado.`);
