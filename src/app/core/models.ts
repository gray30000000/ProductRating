export interface Profile {
  id: string;
  display_name: string;
}

export interface Product {
  id: string;
  barcode: string | null;
  name: string;
  brand: string | null;
  image_url: string | null;
  created_by: string | null;
  created_at: string;
}

export interface Rating {
  id: string;
  product_id: string;
  user_id: string;
  score: number;
  comment: string | null;
  photo_path: string | null;
  created_at: string;
  updated_at: string;
}

export interface RatingWithProduct extends Rating {
  product: Product;
}

export interface RatingWithAuthor extends Rating {
  author: { display_name: string } | null;
}

export interface RatingFull extends RatingWithProduct, RatingWithAuthor {}

export interface Group {
  id: string;
  name: string;
  invite_code: string;
  created_by: string;
  created_at: string;
}

export interface GroupWithMembers extends Group {
  group_members: { user_id: string }[];
}

export interface GroupMember {
  user_id: string;
  joined_at: string;
  profile: { display_name: string } | null;
}

export interface GroupDetail extends Group {
  group_members: GroupMember[];
}
