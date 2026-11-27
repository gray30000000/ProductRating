import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth.service';
import {
  Group,
  GroupDetail,
  GroupWithMembers,
  Product,
  Rating,
  RatingFull,
  RatingWithAuthor,
  RatingWithProduct,
} from './models';
import { supabase, unwrap } from './supabase';

export interface NewProduct {
  barcode: string | null;
  name: string;
  brand: string | null;
  image_url: string | null;
}

export interface RatingInput {
  product_id: string;
  score: number;
  comment: string | null;
  photo_path: string | null;
}

@Injectable({ providedIn: 'root' })
export class DataService {
  private auth = inject(AuthService);
  private get db() {
    return supabase();
  }

  // ---- products ----------------------------------------------------------

  async findProductByBarcode(barcode: string): Promise<Product | null> {
    return unwrap(await this.db.from('products').select('*').eq('barcode', barcode).maybeSingle());
  }

  async getProduct(id: string): Promise<Product | null> {
    return unwrap(await this.db.from('products').select('*').eq('id', id).maybeSingle());
  }

  async createProduct(p: NewProduct): Promise<Product> {
    const res = await this.db.from('products').insert(p).select().single();
    // Someone else added the same barcode a moment ago: use theirs.
    if (res.error?.code === '23505' && p.barcode) {
      const existing = await this.findProductByBarcode(p.barcode);
      if (existing) return existing;
    }
    return unwrap(res);
  }

  async updateProduct(id: string, patch: Partial<NewProduct>): Promise<Product> {
    return unwrap(await this.db.from('products').update(patch).eq('id', id).select().single()) as Product;
  }

  // ---- ratings -----------------------------------------------------------

  async myRatings(): Promise<RatingWithProduct[]> {
    return unwrap(
      await this.db
        .from('ratings')
        .select('*, product:products(*)')
        .eq('user_id', this.auth.uid)
        .order('updated_at', { ascending: false }),
    ) as RatingWithProduct[];
  }

  async myRatingFor(productId: string): Promise<Rating | null> {
    return unwrap(
      await this.db
        .from('ratings')
        .select('*')
        .eq('product_id', productId)
        .eq('user_id', this.auth.uid)
        .maybeSingle(),
    );
  }

  /** All ratings of a product that you can see: yours plus everyone in your groups. */
  async productRatings(productId: string): Promise<RatingWithAuthor[]> {
    return unwrap(
      await this.db
        .from('ratings')
        .select('*, author:profiles(display_name)')
        .eq('product_id', productId)
        .order('updated_at', { ascending: false }),
    ) as RatingWithAuthor[];
  }

  async ratingsByUsers(userIds: string[]): Promise<RatingFull[]> {
    if (!userIds.length) return [];
    return unwrap(
      await this.db
        .from('ratings')
        .select('*, product:products(*), author:profiles(display_name)')
        .in('user_id', userIds)
        .order('updated_at', { ascending: false }),
    ) as RatingFull[];
  }

  async saveRating(r: RatingInput): Promise<Rating> {
    return unwrap(
      await this.db
        .from('ratings')
        .upsert({ ...r, user_id: this.auth.uid }, { onConflict: 'product_id,user_id' })
        .select()
        .single(),
    ) as Rating;
  }

  async deleteRating(id: string): Promise<void> {
    unwrap(await this.db.from('ratings').delete().eq('id', id));
  }

  // ---- groups ------------------------------------------------------------

  async myGroups(): Promise<GroupWithMembers[]> {
    return unwrap(
      await this.db
        .from('groups')
        .select('*, group_members(user_id)')
        .order('created_at', { ascending: true }),
    ) as GroupWithMembers[];
  }

  async getGroup(id: string): Promise<GroupDetail | null> {
    return unwrap(
      await this.db
        .from('groups')
        .select('*, group_members(user_id, joined_at, profile:profiles(display_name))')
        .eq('id', id)
        .maybeSingle(),
    ) as GroupDetail | null;
  }

  async createGroup(name: string): Promise<Group> {
    return unwrap(await this.db.rpc('create_group', { group_name: name })) as Group;
  }

  async joinGroup(code: string): Promise<Group> {
    return unwrap(await this.db.rpc('join_group', { code })) as Group;
  }

  async resetInviteCode(groupId: string): Promise<string> {
    return unwrap(await this.db.rpc('reset_invite_code', { g: groupId })) as string;
  }

  async renameGroup(groupId: string, name: string): Promise<void> {
    unwrap(await this.db.from('groups').update({ name: name.trim() }).eq('id', groupId));
  }

  async removeMember(groupId: string, userId: string): Promise<void> {
    unwrap(
      await this.db.from('group_members').delete().eq('group_id', groupId).eq('user_id', userId),
    );
  }

  async deleteGroup(groupId: string): Promise<void> {
    unwrap(await this.db.from('groups').delete().eq('id', groupId));
  }
}
