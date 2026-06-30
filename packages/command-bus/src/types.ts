/**
 * @fileoverview The command descriptor contract — the heart of the
 * Winbit32NT "PowerShell moment".
 *
 * An app registers each capability ONCE as a {@link CommandDescriptor}:
 * name, human/agent copy, a flat parameter spec and a handler. The desktop
 * UI runs it (a button, a menu item, a wizard step) and an MCP agent runs
 * it — both call the same handler. One implementation underneath.
 *
 * The parameter spec is deliberately a flat map of primitives so a command
 * is droppable into the existing winbit32MCP server unchanged: it is a
 * superset of @winbit32/wallet-kit's `KitToolParam`/`KitToolDescriptor`,
 * which winbit32MCP already mounts via `registerWalletKitMcpTools` ->
 * `kitParamsToZodShape`. Keep the four primitive types so that 1:1 mapping
 * to zod AND to JSON Schema stays trivial; richer shapes are a deliberate
 * non-goal for v1 (they would need a host-side upgrade to map).
 */

/**
 * Primitive parameter types. Limited to the four a host can map 1:1 to a
 * zod raw shape and to JSON Schema. Arrays/objects are intentionally out of
 * scope for v1 so every command stays mountable by the deployed MCP server.
 */
export type CommandParamType = 'string' | 'number' | 'integer' | 'boolean';

/** A single parameter. The first three fields ARE the wallet-kit contract;
 * the rest are optional enrichments that older hosts safely ignore but that
 * the in-bus validator and the JSON Schema generator honour. */
export interface CommandParam {
	type: CommandParamType;
	description: string;
	required?: boolean;
	/** Allowed values; validated in-bus and emitted into the JSON Schema. */
	enum?: ReadonlyArray<string | number>;
	/** Inclusive lower bound for `number`/`integer`. */
	minimum?: number;
	/** Inclusive upper bound for `number`/`integer`. */
	maximum?: number;
	/** Documented default (surfaced in schema/docs; not auto-applied to input). */
	default?: string | number | boolean;
}

/** A flat parameter map keyed by parameter name. */
export type CommandParams = Record<string, CommandParam>;

/** Arbitrary, untrusted handler input (from a UI form or an agent). */
export type CommandInput = Record<string, unknown>;

/**
 * What a command may touch — metadata that lets hosts and the UI route a
 * command through the right custody path. The kernel does not enforce this;
 * it carries it so callers can.
 *
 * - `none`   read-only / local; safe to run unattended.
 * - `cosign` moves funds; must round-trip a human cosigner (QR / extension).
 * - `key`    needs raw key material supplied (the operator-risk path).
 */
export type CommandCustody = 'none' | 'cosign' | 'key';

/** A worked invocation, shown in docs and the AI titlebar button. */
export interface CommandExample {
	args: CommandInput;
	/** Plain-language "this does …" for the example. */
	does: string;
}

/**
 * A registered capability. The first five fields are the executable
 * contract; the remainder is NT metadata for grouping, the AI button and
 * custody routing, and is ignored by the flat MCP tool-descriptor contract.
 */
export interface CommandDescriptor {
	/** Unprefixed, snake_case, unique (e.g. `zec_scan_start`). Hosts prefix it. */
	name: string;
	/** Short human title (Title Case). */
	title: string;
	/** What it does + how to use it — read by humans AND agents. */
	description: string;
	/** Flat parameter spec. */
	params: CommandParams;
	/** Does the work. Returns a JSON-able value; throw `Error(message)` to fail. */
	handler: (input: CommandInput) => unknown | Promise<unknown>;

	/** Owning app/manifest id, e.g. `cosign.exe` — groups commands per window. */
	app?: string;
	/** One-line "what an agent does with THIS app", for the AI button. */
	summary?: string;
	/** A worked example invocation. */
	example?: CommandExample;
	/** Expose to agents (MCP)? Default `true`. Human-play commands set `false`. */
	agentExposed?: boolean;
	/** Custody class; default `none`. */
	custody?: CommandCustody;
}

/**
 * The framework-free tool descriptor an MCP host mounts. Structurally
 * identical to @winbit32/wallet-kit's `KitToolDescriptor`, so winbit32MCP
 * mounts NT commands with the exact same code path it uses for the kit.
 * Produced by {@link "./mcp".toToolDescriptors}.
 */
export interface CommandToolDescriptor {
	name: string;
	title: string;
	description: string;
	params: CommandParams;
	/** Validates input, then runs; throws on failure so the host can wrap it. */
	handler: (input: CommandInput) => Promise<unknown>;
}

/** A minimal JSON Schema (draft-07-ish) for a command's parameters. */
export interface CommandJsonSchema {
	type: 'object';
	properties: Record<string, CommandJsonSchemaProperty>;
	required?: string[];
	additionalProperties: false;
}

/** A single property within {@link CommandJsonSchema}. */
export interface CommandJsonSchemaProperty {
	type: CommandParamType;
	description: string;
	enum?: Array<string | number>;
	minimum?: number;
	maximum?: number;
	default?: string | number | boolean;
}
