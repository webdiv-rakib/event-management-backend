export interface ICreateExamplePayload {
	title: string;
	description?: string;
	isActive?: boolean;
}

export interface IUpdateExamplePayload {
	title?: string;
	description?: string;
	isActive?: boolean;
}
